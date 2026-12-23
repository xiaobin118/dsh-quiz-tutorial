/**
 * dsh-quiz — Host half.
 *
 * Serves the review decks to the Web UI and lets the agent turn any review
 * context into a deck:
 *   GET  /dsh-quiz/decks        -> { ok, decks, errors }
 *   POST /dsh-quiz/decks/delete -> { ok, message } | { ok:false, code, message }
 *   GET  /dsh-quiz/mermaid.min.js -> pinned local Mermaid 11 UMD runtime
 *   tool quiz_list_decks        -> list installed decks
 *   tool quiz_save_deck         -> validate + write one deck JSON
 *   tool quiz_delete_deck       -> remove a user deck
 *
 * Decks live in <DSH_HOME>/dsh-quiz/decks/<id>.json.  The plugin ships no
 * built-in decks: every deck is created by the agent (quiz_save_deck / the
 * dsh-quiz skill) or written by the user, and can be deleted from the page.
 *
 * Two invariants keep the store addressable and honest:
 *   - the file name must be exactly `<id>.json`; a deck whose content id and
 *     file name disagree is reported in `errors` and skipped, so listing and
 *     delete address the same file the loader read (see I4 in the 1.0.0 audit);
 *   - MAX_DECK_BYTES is enforced in bytes on both write and read, so a save
 *     never reports success for a file the list would then refuse (C2).
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PACKAGE_DIR = dirname(fileURLToPath(import.meta.url))
const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const USER_DIR = join(DSH_HOME, 'dsh-quiz', 'decks')
const ROUTE = '/dsh-quiz/decks'
const DELETE_ROUTE = '/dsh-quiz/decks/delete'
const MERMAID_ROUTE = '/dsh-quiz/mermaid.min.js'
const MERMAID_FILE = join(PACKAGE_DIR, 'vendor', 'mermaid.min.js')
const MAX_DECK_BYTES = 512 * 1024
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/
const DIAGNOSIS_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,79}$/
const DIAGNOSIS_CATEGORIES = new Set([
  'definition',
  'condition',
  'concept',
  'strategy',
  'calculation',
  'counterexample',
  'transfer',
])
const JSON_MEDIA_TYPE = /^application\/json(?:\s*;|$)/i
const SKILL_NAME = 'dsh-quiz'
const SKILL_DESCRIPTION = '从当前复习内容直接生成一套「刷题场」题集：自己算对每道题的答案与中间量，可用表格/Mermaid 表达结构，用 quiz_save_deck 保存，用户打开刷题场刷新即可练习。'
const SKILL_WHEN_TO_USE = '用户说 /skill dsh-quiz、想复习或备考某个主题、或要求根据讲义、错题、对话内容生成练习题时。'

/** Every bound the Host enforces, in one place, so save and read agree. */
const LIMITS = Object.freeze({
  deckBytes: MAX_DECK_BYTES,
  id: 64,
  title: 120,
  subject: 60,
  description: 600,
  questionId: 64,
  topic: 80,
  level: 20,
  prompt: 4000,
  conditions: 600,
  formula: 800,
  pitfall: 600,
  stepTitle: 120,
  stepBody: 4000,
  stepMatrices: 4,
  noteTitle: 120,
  noteBody: 2000,
  optionText: 400,
  optionNote: 300,
  inputLabel: 40,
  matrixLabel: 80,
  questions: 100,
  steps: 40,
  notes: 20,
  inputs: 8,
  optionsMin: 2,
  optionsMax: 6,
  matrixDim: 12,
  diagnosisId: 80,
  diagnosisKnowledgeId: 80,
  diagnosisLabel: 200,
  knowledgeIds: 20,
  knowledgeId: 80,
  variantFamilyId: 80,
})

const DECK_SCHEMA_HINT = `deck JSON 结构（必填项见括号）：
{
  "id": "小写字母/数字/-/_ 的短 id（必填，同时决定文件名 <id>.json）",
  "title": "题集标题（必填）",
  "subject": "学科/课程，如 机器学习、SQL（必填）",
  "description": "一句话说明（可选）",
  "notes": [{"title": "速查卡标题", "body": "公式/要点正文"}],
  "questions": [{
    "id": "q1",
    "topic": "考点名（必填）",
    "level": "难度·题型，如 进阶·找错（≤20 字）",
    "prompt": "题干（必填）",
    "inputs": [{"label": "X", "matrix": [[1,2],[3,4]]}, {"label": "b", "scalar": -1}],
    "conditions": "P=0、S=1 之类的补充条件",
    "options": [{"kind": "matrix", "matrix": [[...]], "note": "这选项为什么错（可选）",
                 "diagnosis": {"id": "kmeans-objective-omit-n", "knowledgeId": "kmeans.objective",
                               "label": "目标函数缺少 1/n", "category": "condition"}},
                {"kind": "text", "text": "文字选项"}],
    "answer": 0,  // 单选：0 基下标
    "answers": [0, 2],  // 多选：2 个及以上正确项，自动升序；answer/answers 二选一
    "formula": "本题用到的公式/知识点",
    "pitfall": "易错点",
    "steps": [{"title": "第 1 步 · ...", "body": "逐步手算，写出中间量",
               "matrices": [{"label": "中间结果", "matrix": [[...]]}]}]
  }]
}
规则：每题 options 2–6 个；单选写 answer（0 基下标），多选写 answers（至少 2 个唯一下标，自动升序保存），
两者只能出现一个；矩阵必须是矩形数字数组；所有答案与中间量必须真实计算过，不许估算。
可选误区元数据：错误选项可带 diagnosis {id, knowledgeId, label, category}；id 必填、稳定且匹配 ^[a-z0-9][a-z0-9._-]{0,79}$，
knowledgeId 可省略或同格式；label ≤200 字；category 只能是 definition/condition/concept/strategy/calculation/counterexample/transfer；
保留 note 自由文本，不要把诊断信息只写在 note 里。可选 variantFamilyId（同一变式家族）与 knowledgeIds（知识点 id 数组）。
公式写法（硬性）：所有数学必须写成 LaTeX 并用 $...$ 包住（独立公式用 $$...$$），例如 $\\mu_k$、$\\sigma_k^2$、$\\hat{x}_i$、
$H_{out} = \\lfloor(H + 2P - K)/S\\rfloor + 1$、$$J = \\sum_{k=1}^{K} \\|x - \\mu_k\\|^2$$。
不要用 Unicode 数学符号（μ、σ²、Σ_{k}、×）代替 LaTeX，也不要在 $...$ 外写裸 _ / ^；渲染器是 KaTeX，不执行 HTML、不加载远程图片/链接。
单套题集序列化后上限 512 KiB，超过会在写入前被拒绝。
出题质量：先列考点蓝图；每题答案与中间量先独立复算；每个错误选项的 note 写具体错因；正确项不要最长、最含糊或总在同一位置。`

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** C0 controls except LF: these are almost always a LaTeX escape eaten by JSON. */
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u000d\t]/

/** `$...$` must stay on one line; a newline here is usually a broken `\nabla`. */
function inlineMathHasNewline(text) {
  let i = 0
  while (i < text.length) {
    if (text[i] !== '$') {
      i += 1
      continue
    }
    if (text[i + 1] === '$') {
      const close = text.indexOf('$$', i + 2)
      if (close === -1) return false
      i = close + 2
      continue
    }
    const close = text.indexOf('$', i + 1)
    if (close === -1) return false
    if (text.slice(i + 1, close).includes('\n')) return true
    i = close + 1
  }
  return false
}

/**
 * Trimmed string with an explicit length failure.  Never slices: silently
 * cutting a prompt or a worked step corrupts the deck (I1).
 */
function bounded(value, max, path, errors) {
  if (typeof value !== 'string') return ''
  // Normalize CRLF first so only a stray CR (a broken `\right`) is rejected.
  const trimmed = value.replace(/\r\n/g, '\n').trim()
  if (trimmed.length > max) {
    errors.push(`${path} 超过 ${max} 字符上限（当前 ${trimmed.length} 字符），请缩短后重试`)
  }
  if (CONTROL_CHARS.test(trimmed)) {
    errors.push(`${path} 含有控制字符（如制表符）；JSON 里 LaTeX 反斜杠要双写：\\\\times 而不是 \\times`)
  }
  if (inlineMathHasNewline(trimmed)) {
    errors.push(`${path} 的行内公式里有换行；\\nabla、\\neq 这类命令在 JSON 里也要写双反斜杠`)
  }
  return trimmed
}

function numberValue(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

function normalizeMatrix(raw, path, errors) {
  const maxDim = LIMITS.matrixDim
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.push(`${path} 必须是二维数字数组`)
    return null
  }
  if (raw.length > maxDim) {
    errors.push(`${path} 行数不能超过 ${maxDim}`)
    return null
  }
  const width = Array.isArray(raw[0]) ? raw[0].length : 0
  if (width === 0 || width > maxDim) {
    errors.push(`${path} 每行必须有 1–${maxDim} 个数`)
    return null
  }
  const out = []
  for (let i = 0; i < raw.length; i += 1) {
    const row = raw[i]
    if (!Array.isArray(row) || row.length !== width) {
      errors.push(`${path} 第 ${i + 1} 行的列数与首行不一致`)
      return null
    }
    const cells = []
    for (let j = 0; j < row.length; j += 1) {
      const n = numberValue(row[j])
      if (n === null) {
        errors.push(`${path}[${i + 1}][${j + 1}] 不是有限数字`)
        return null
      }
      cells.push(n)
    }
    out.push(cells)
  }
  return out
}

function normalizeInputs(raw, path, errors) {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) {
    errors.push(`${path}.inputs 必须是数组`)
    return []
  }
  if (raw.length > LIMITS.inputs) {
    errors.push(`${path}.inputs 最多 ${LIMITS.inputs} 项`)
    return []
  }
  const out = []
  for (let i = 0; i < raw.length; i += 1) {
    const input = raw[i]
    const at = `${path}.inputs[${i + 1}]`
    if (!isRecord(input)) {
      errors.push(`${at} 必须是对象`)
      continue
    }
    const label = bounded(input.label, LIMITS.inputLabel, `${at}.label`, errors)
    if (!label) {
      errors.push(`${at}.label 不能为空`)
      continue
    }
    const hasMatrix = input.matrix !== undefined
    const hasScalar = input.scalar !== undefined
    if (hasMatrix === hasScalar) {
      errors.push(`${at} 必须且只能提供 matrix 或 scalar 之一`)
      continue
    }
    if (hasMatrix) {
      const matrix = normalizeMatrix(input.matrix, `${at}.matrix`, errors)
      if (matrix) out.push({ label, matrix })
    } else {
      const scalar = numberValue(input.scalar)
      if (scalar === null) errors.push(`${at}.scalar 不是有限数字`)
      else out.push({ label, scalar })
    }
  }
  return out
}

function normalizeDiagnosis(raw, path, errors) {
  if (raw === undefined) return undefined
  if (!isRecord(raw)) {
    errors.push(`${path}.diagnosis 必须是对象`)
    return undefined
  }
  const at = `${path}.diagnosis`
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (!id) errors.push(`${at}.id 不能为空`)
  else if (!DIAGNOSIS_ID_PATTERN.test(id)) {
    errors.push(`${at}.id 必须是以小写字母或数字开头的稳定 id（只含小写字母、数字、.、_、-，最长 80 字符）`)
  }
  let knowledgeId
  if (raw.knowledgeId !== undefined) {
    knowledgeId = typeof raw.knowledgeId === 'string' ? raw.knowledgeId.trim() : ''
    if (!knowledgeId) errors.push(`${at}.knowledgeId 不能为空（如不需可省略）`)
    else if (!DIAGNOSIS_ID_PATTERN.test(knowledgeId)) {
      errors.push(`${at}.knowledgeId 必须匹配 ^[a-z0-9][a-z0-9._-]{0,79}$`)
    }
  }
  let label
  if (raw.label !== undefined) {
    label = typeof raw.label === 'string' ? raw.label.trim() : ''
    if (!label) errors.push(`${at}.label 不能为空（如不需可省略）`)
    else if (label.length > LIMITS.diagnosisLabel) {
      errors.push(`${at}.label 超过 ${LIMITS.diagnosisLabel} 字符上限（当前 ${label.length} 字符），请缩短后重试`)
    } else if (CONTROL_CHARS.test(label)) {
      errors.push(`${at}.label 含有控制字符`)
    }
  }
  let category
  if (raw.category !== undefined) {
    if (typeof raw.category !== 'string' || !DIAGNOSIS_CATEGORIES.has(raw.category)) {
      errors.push(`${at}.category 只能是 ${[...DIAGNOSIS_CATEGORIES].join(' / ')}`)
    } else {
      category = raw.category
    }
  }
  if (!id) return undefined
  const out = { id }
  if (knowledgeId) out.knowledgeId = knowledgeId
  if (label) out.label = label
  if (category) out.category = category
  return out
}

function normalizeKnowledgeIds(raw, path, errors, allowLegacy = false) {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) {
    errors.push(`${path}.knowledgeIds 必须是字符串数组`)
    return []
  }
  if (raw.length > LIMITS.knowledgeIds) {
    errors.push(`${path}.knowledgeIds 最多 ${LIMITS.knowledgeIds} 个`)
    return []
  }
  const out = []
  for (let i = 0; i < raw.length; i += 1) {
    const at = `${path}.knowledgeIds[${i + 1}]`
    const value = typeof raw[i] === 'string' ? raw[i].trim() : ''
    if (!value) {
      errors.push(`${at} 不能为空`)
      continue
    }
    if (value.length > LIMITS.knowledgeId) {
      errors.push(`${at} 超过 ${LIMITS.knowledgeId} 字符上限（当前 ${value.length} 字符）`)
      continue
    }
    if (CONTROL_CHARS.test(value)) {
      errors.push(`${at} 含有控制字符`)
      continue
    }
    if (!allowLegacy && !DIAGNOSIS_ID_PATTERN.test(value)) {
      errors.push(`${at} 必须匹配 ^[a-z0-9][a-z0-9._-]{0,79}$（稳定知识点 id，如 ml.clustering.kmeans）`)
      continue
    }
    if (!out.includes(value)) out.push(value)
  }
  return out
}

function normalizeOptions(raw, path, errors) {
  if (!Array.isArray(raw) || raw.length < LIMITS.optionsMin || raw.length > LIMITS.optionsMax) {
    errors.push(`${path}.options 必须是 ${LIMITS.optionsMin}–${LIMITS.optionsMax} 个选项的数组`)
    return []
  }
  const out = []
  const seen = new Set()
  for (let i = 0; i < raw.length; i += 1) {
    const option = raw[i]
    const at = `${path}.options[${i + 1}]`
    if (!isRecord(option)) {
      errors.push(`${at} 必须是对象`)
      continue
    }
    const kind = option.kind === 'matrix' ? 'matrix' : option.kind === 'text' ? 'text' : ''
    if (!kind) {
      errors.push(`${at}.kind 只能是 "matrix" 或 "text"`)
      continue
    }
    const note = bounded(option.note, LIMITS.optionNote, `${at}.note`, errors) || undefined
    const diagnosis = normalizeDiagnosis(option.diagnosis, at, errors)
    if (kind === 'matrix') {
      const matrix = normalizeMatrix(option.matrix, `${at}.matrix`, errors)
      if (!matrix) continue
      const key = `m:${JSON.stringify(matrix)}`
      if (seen.has(key)) {
        errors.push(`${at} 与前面的选项重复`)
        continue
      }
      seen.add(key)
      out.push({ kind, matrix, ...(note ? { note } : {}), ...(diagnosis ? { diagnosis } : {}) })
    } else {
      const value = bounded(option.text, LIMITS.optionText, `${at}.text`, errors)
      if (!value) {
        errors.push(`${at}.text 不能为空`)
        continue
      }
      const key = `t:${value}`
      if (seen.has(key)) {
        errors.push(`${at} 与前面的选项重复`)
        continue
      }
      seen.add(key)
      out.push({ kind, text: value, ...(note ? { note } : {}), ...(diagnosis ? { diagnosis } : {}) })
    }
  }
  return out
}

function normalizeSteps(raw, path, errors) {
  if (!Array.isArray(raw) || raw.length === 0) {
    errors.push(`${path}.steps 至少要有一步`)
    return []
  }
  if (raw.length > LIMITS.steps) {
    errors.push(`${path}.steps 最多 ${LIMITS.steps} 步`)
    return []
  }
  const out = []
  for (let i = 0; i < raw.length; i += 1) {
    const step = raw[i]
    const at = `${path}.steps[${i + 1}]`
    if (!isRecord(step)) {
      errors.push(`${at} 必须是对象`)
      continue
    }
    const title = bounded(step.title, LIMITS.stepTitle, `${at}.title`, errors)
    const body = bounded(step.body, LIMITS.stepBody, `${at}.body`, errors)
    if (!title) errors.push(`${at}.title 不能为空`)
    if (!body) errors.push(`${at}.body 不能为空`)
    if (!title || !body) continue
    const normalized = { title, body }
    if (Array.isArray(step.matrices) && step.matrices.length > 0) {
      if (step.matrices.length > LIMITS.stepMatrices) {
        errors.push(`${at}.matrices 最多 ${LIMITS.stepMatrices} 个矩阵`)
      } else {
        const matrices = []
        for (let j = 0; j < step.matrices.length; j += 1) {
          const entry = step.matrices[j]
          const atM = `${at}.matrices[${j + 1}]`
          if (!isRecord(entry)) {
            errors.push(`${atM} 必须是对象`)
            continue
          }
          const label = bounded(entry.label, LIMITS.matrixLabel, `${atM}.label`, errors)
          const matrix = normalizeMatrix(entry.matrix, `${atM}.matrix`, errors)
          if (matrix) matrices.push(label ? { label, matrix } : { matrix })
        }
        if (matrices.length > 0) normalized.matrices = matrices
      }
    }
    out.push(normalized)
  }
  return out
}

function normalizeNotes(raw, path, errors) {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) {
    errors.push(`${path}.notes 必须是数组`)
    return []
  }
  if (raw.length > LIMITS.notes) {
    errors.push(`${path}.notes 最多 ${LIMITS.notes} 张速查卡`)
    return []
  }
  const out = []
  for (let i = 0; i < raw.length; i += 1) {
    const note = raw[i]
    const at = `${path}.notes[${i + 1}]`
    if (!isRecord(note)) {
      errors.push(`${at} 必须是对象`)
      continue
    }
    const title = bounded(note.title, LIMITS.noteTitle, `${at}.title`, errors)
    const body = bounded(note.body, LIMITS.noteBody, `${at}.body`, errors)
    if (!title || !body) {
      errors.push(`${at} 的 title / body 不能为空`)
      continue
    }
    out.push({ title, body })
  }
  return out
}

/**
 * One question has either a single `answer` index or a multi-select `answers`
 * array, never both.  Multi-select answers are validated strictly (integers,
 * in range, unique, at least two) and stored sorted so the client can compare
 * them as a set without caring about authoring order.
 */
function normalizeAnswerFields(question, options, path, errors) {
  const hasSingle = question.answer !== undefined
  const hasMulti = question.answers !== undefined
  if (hasSingle && hasMulti) {
    errors.push(`${path}.answer 与 ${path}.answers 只能二选一`)
    return null
  }
  if (!hasSingle && !hasMulti) {
    errors.push(`${path} 必须提供 answer（单选）或 answers（多选）`)
    return null
  }
  if (hasSingle) {
    const answer = Number.isInteger(question.answer) ? question.answer : numberValue(question.answer)
    if (!Number.isInteger(answer) || answer < 0 || answer >= options.length) {
      errors.push(`${path}.answer 必须是 0 到 ${Math.max(options.length - 1, 0)} 之间的整数下标`)
      return null
    }
    return { answer }
  }
  if (!Array.isArray(question.answers)) {
    errors.push(`${path}.answers 必须是数组`)
    return null
  }
  if (question.answers.length < 2) {
    errors.push(`${path}.answers 至少要有 2 个正确项下标`)
    return null
  }
  if (question.answers.length > options.length) {
    errors.push(`${path}.answers 不能超过选项数（当前 ${options.length} 个）`)
    return null
  }
  const seen = new Set()
  let valid = true
  for (const value of question.answers) {
    if (!Number.isInteger(value)) {
      errors.push(`${path}.answers 的每一项都必须是整数下标`)
      valid = false
      continue
    }
    if (value < 0 || value >= options.length) {
      errors.push(`${path}.answers 的 ${value} 超出 0 到 ${Math.max(options.length - 1, 0)} 的范围`)
      valid = false
      continue
    }
    if (seen.has(value)) {
      errors.push(`${path}.answers 含有重复下标 ${value}`)
      valid = false
      continue
    }
    seen.add(value)
  }
  if (!valid) return null
  return { answers: [...question.answers].sort((left, right) => left - right) }
}

function normalizeDeck(raw, options = {}) {
  const errors = []
  // Deck files written before the stable-id rule may contain opaque but
  // otherwise valid knowledge ids. Loading keeps them readable; new saves
  // still enforce the stable-id pattern.
  const allowLegacyKnowledgeIds = options !== null && typeof options === 'object'
    && options.allowLegacyKnowledgeIds === true
  if (!isRecord(raw)) return { errors: ['题集必须是 JSON 对象'] }
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (!ID_PATTERN.test(id)) {
    errors.push('id 只能包含小写字母、数字、-、_，以字母或数字开头，且最长 64 字符')
  }
  const title = bounded(raw.title, LIMITS.title, 'title', errors)
  if (!title) errors.push('title 不能为空')
  const subject = bounded(raw.subject, LIMITS.subject, 'subject', errors)
  if (!subject) errors.push('subject 不能为空')
  const description = bounded(raw.description, LIMITS.description, 'description', errors)
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) {
    errors.push('questions 至少要有 1 道题')
    return { errors }
  }
  if (raw.questions.length > LIMITS.questions) {
    errors.push(`questions 最多 ${LIMITS.questions} 道题`)
    return { errors }
  }
  const questions = []
  const questionIds = new Set()
  for (let i = 0; i < raw.questions.length; i += 1) {
    const question = raw.questions[i]
    const at = `questions[${i + 1}]`
    if (!isRecord(question)) {
      errors.push(`${at} 必须是对象`)
      continue
    }
    const qid = bounded(question.id, LIMITS.questionId, `${at}.id`, errors) || `q${i + 1}`
    if (questionIds.has(qid)) {
      errors.push(`${at}.id 与前面的题目重复：${qid}（同一题集内题目 id 必须唯一）`)
      continue
    }
    questionIds.add(qid)
    const topic = bounded(question.topic, LIMITS.topic, `${at}.topic`, errors)
    if (!topic) errors.push(`${at}.topic 不能为空`)
    const prompt = bounded(question.prompt, LIMITS.prompt, `${at}.prompt`, errors)
    if (!prompt) errors.push(`${at}.prompt 不能为空`)
    const options = normalizeOptions(question.options, at, errors)
    if (options.length < LIMITS.optionsMin) errors.push(`${at}.options 至少要有 ${LIMITS.optionsMin} 个有效选项`)
    const knowledgeIds = normalizeKnowledgeIds(question.knowledgeIds, at, errors, allowLegacyKnowledgeIds)
    let variantFamilyId
    if (question.variantFamilyId !== undefined) {
      variantFamilyId = typeof question.variantFamilyId === 'string' ? question.variantFamilyId.trim() : ''
      if (!variantFamilyId) errors.push(`${at}.variantFamilyId 不能为空（如不需可省略）`)
      else if (variantFamilyId.length > LIMITS.variantFamilyId) {
        errors.push(`${at}.variantFamilyId 超过 ${LIMITS.variantFamilyId} 字符上限（当前 ${variantFamilyId.length} 字符）`)
      } else if (!DIAGNOSIS_ID_PATTERN.test(variantFamilyId)) {
        errors.push(`${at}.variantFamilyId 必须匹配 ^[a-z0-9][a-z0-9._-]{0,79}$`)
      }
    }
    const answerFields = normalizeAnswerFields(question, options, at, errors)
    const steps = normalizeSteps(question.steps, at, errors)
    const inputs = normalizeInputs(question.inputs, at, errors)
    if (!topic || !prompt || options.length < LIMITS.optionsMin || answerFields === null || steps.length === 0) continue
    const normalized = {
      id: qid,
      topic,
      level: bounded(question.level, LIMITS.level, `${at}.level`, errors) || '基础',
      prompt,
      inputs,
      conditions: bounded(question.conditions, LIMITS.conditions, `${at}.conditions`, errors),
      options,
      ...answerFields,
      formula: bounded(question.formula, LIMITS.formula, `${at}.formula`, errors),
      steps,
      pitfall: bounded(question.pitfall, LIMITS.pitfall, `${at}.pitfall`, errors),
      ...(knowledgeIds.length > 0 ? { knowledgeIds } : {}),
      ...(variantFamilyId ? { variantFamilyId } : {}),
    }
    questions.push(normalized)
  }
  const notes = normalizeNotes(raw.notes, 'deck', errors)
  if (questions.length === 0) errors.push('没有一道题通过校验')
  if (errors.length > 0) return { errors }
  return {
    errors: [],
    deck: {
      version: 1,
      id,
      title,
      subject,
      description,
      notes,
      questions,
    },
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  const kib = bytes / 1024
  return `${Number.isInteger(kib) ? kib : kib.toFixed(1)} KiB`
}

/** A deck that normalizes cleanly but cannot fit the read budget. */
class DeckSizeError extends Error {
  constructor(bytes) {
    super(`题集 JSON 为 ${formatBytes(bytes)}，超过 ${formatBytes(MAX_DECK_BYTES)} 上限；`
      + '请减少题数、步骤或文字长度后重试（未写入任何文件）')
    this.name = 'DeckSizeError'
    this.bytes = bytes
    this.limit = MAX_DECK_BYTES
  }
}

function serializeDeck(deck) {
  return `${JSON.stringify(deck, null, 2)}\n`
}

/** Shared read path: measure bytes, not UTF-16 code units. */
function readDeckFile(path) {
  const buffer = readFileSync(path)
  if (buffer.length > MAX_DECK_BYTES) {
    throw new Error(`文件为 ${formatBytes(buffer.length)}，超过 ${formatBytes(MAX_DECK_BYTES)} 上限，未加载`)
  }
  return JSON.parse(buffer.toString('utf8'))
}

function decksIn(dir, source, errors, decks) {
  if (dir === undefined || !existsSync(dir)) return
  let names = []
  try {
    names = readdirSync(dir).filter((name) => name.endsWith('.json')).sort()
  } catch (error) {
    errors.push(`${source}: 无法读取目录 ${dir}: ${error instanceof Error ? error.message : String(error)}`)
    return
  }
  for (const name of names) {
    const path = join(dir, name)
    try {
      const result = normalizeDeck(readDeckFile(path), { allowLegacyKnowledgeIds: true })
      if (result.errors.length > 0) {
        errors.push(`${source}/${name}: ${result.errors.slice(0, 3).join('；')}`)
        continue
      }
      const expected = `${result.deck.id}.json`
      if (name !== expected) {
        errors.push(`${source}/${name}: 文件名必须与题集 id 一致（应命名为 ${expected}），已跳过该文件`)
        continue
      }
      decks.set(result.deck.id, { ...result.deck, source, fileName: name })
    } catch (error) {
      errors.push(`${source}/${name}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
}

/** Read the user's deck directory.  There are no built-in decks. */
function loadDecks(options = {}) {
  const userDir = options.userDir ?? USER_DIR
  const decks = new Map()
  const errors = []
  decksIn(userDir, 'user', errors, decks)
  const list = [...decks.values()].sort((left, right) => left.title.localeCompare(right.title, 'zh'))
  return { decks: list, errors }
}

function deckSummary(deck) {
  return {
    id: deck.id,
    title: deck.title,
    subject: deck.subject,
    description: deck.description,
    questionCount: deck.questions.length,
    source: deck.source,
  }
}

function tempPathFor(target) {
  return `${target}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Write one deck after proving it fits the read budget.  Serialize once, check
 * bytes, then rename — a save either lands readable or reports failure (C2).
 */
function saveDeckFile(deck, dir = USER_DIR) {
  const serialized = serializeDeck(deck)
  const bytes = Buffer.byteLength(serialized, 'utf8')
  if (bytes > MAX_DECK_BYTES) throw new DeckSizeError(bytes)
  mkdirSync(dir, { recursive: true })
  const target = join(dir, `${deck.id}.json`)
  const temp = tempPathFor(target)
  try {
    writeFileSync(temp, serialized, 'utf8')
    renameSync(temp, target)
  } catch (error) {
    try {
      unlinkSync(temp)
    } catch {
      /* temp file may not exist */
    }
    throw error
  }
  return { path: target, bytes }
}

function deleteUserDeck(id, dir = USER_DIR) {
  if (!ID_PATTERN.test(id)) return { ok: false, code: 'invalid-id', message: 'id 格式不合法。' }
  const target = join(dir, `${id}.json`)
  if (!existsSync(target)) {
    return { ok: false, code: 'not-found', message: `没有找到题集 ${id}。` }
  }
  try {
    unlinkSync(target)
  } catch (error) {
    return {
      ok: false,
      code: 'delete-failed',
      message: `删除失败：${error instanceof Error ? error.message : String(error)}`,
    }
  }
  return { ok: true, message: `已删除用户题集 ${id}。` }
}

function skillBody() {
  try {
    return readFileSync(join(PACKAGE_DIR, 'skill.md'), 'utf8')
  } catch {
    return '# 出题\n\n调用 quiz_list_decks，再用 quiz_save_deck 保存经过验算的题集。'
  }
}

async function readJsonBody(req, limit = 16 * 1024) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > limit) throw new Error('request body too large')
    chunks.push(buffer)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw.trim()) return {}
  return JSON.parse(raw)
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

function sendError(res, status, code, message) {
  sendJson(res, status, { ok: false, code, message })
}

const REJECTION_MESSAGES = {
  401: 'browser session required',
  403: 'request rejected by the connection trust fence',
  503: 'connection service unavailable',
}

/**
 * DSH's Host/Origin and browser-session fence, across the route API migration.
 * Legacy hosts perform the check here; new hosts authorize required routes
 * before dispatch and supply the admitted Peer. Never infer admission merely
 * from the existence of admit(), or repeat authentication in the handler.
 */
function trustRejection(connection, req, peer) {
  const host = String(req?.headers?.host ?? '').trim()
  if (host === '') return 403
  if (typeof connection?.requestRejection === 'function') {
    const rejection = connection.requestRejection(req)
    return typeof rejection === 'number' ? rejection : undefined
  }
  if (typeof connection?.admit === 'function') {
    if (peer?.signal?.aborted !== false) return 401
    if (peer.principal?.kind !== 'owner') return 403
    return undefined
  }
  return 503
}

function isJsonRequest(req) {
  return JSON_MEDIA_TYPE.test(String(req?.headers?.['content-type'] ?? ''))
}

/**
 * Serve the pinned Mermaid runtime.  This is a fixed, same-origin asset with no
 * user data, so it does not need the deck route's content-type/body handling;
 * it still refuses non-read methods and answers 404 when the vendor file is
 * absent (a broken install is visible instead of silently blank).
 */
function createMermaidRoute({ file = MERMAID_FILE } = {}) {
  return {
    handler(req, res) {
      const method = String(req?.method ?? 'GET').toUpperCase()
      if (method !== 'GET' && method !== 'HEAD') {
        if (typeof res.setHeader === 'function') res.setHeader('allow', 'GET, HEAD')
        res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' })
        res.end()
        return
      }
      let body
      try {
        body = readFileSync(file)
      } catch {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
        res.end()
        return
      }
      const headers = {
        'content-type': 'text/javascript; charset=utf-8',
        'cache-control': 'public, max-age=3600',
        'content-length': body.length,
      }
      res.writeHead(200, headers)
      res.end(method === 'HEAD' ? undefined : body)
    },
  }
}

/**
 * Route handlers, extracted so tests can drive them with stub req/res and a
 * stub connection without booting a DSH server.
 */
function createDeckRoutes({ connection, store = {} } = {}) {
  const dirs = { userDir: store.userDir }

  function reject(req, res, allowed, peer) {
    const rejection = trustRejection(connection, req, peer)
    if (rejection !== undefined) {
      sendError(res, rejection, rejection === 401 ? 'unauthenticated' : rejection === 403 ? 'forbidden' : 'unavailable',
        REJECTION_MESSAGES[rejection] ?? 'request rejected')
      return true
    }
    const method = String(req?.method || '').toUpperCase()
    if (method !== allowed) {
      if (typeof res.setHeader === 'function') res.setHeader('allow', allowed)
      sendError(res, 405, 'method-not-allowed', `${allowed} required`)
      return true
    }
    return false
  }

  function getDecks(req, res, peer) {
    if (reject(req, res, 'GET', peer)) return
    try {
      const { decks, errors } = loadDecks(dirs)
      sendJson(res, 200, { ok: true, decks, errors })
    } catch (error) {
      sendError(res, 500, 'internal', error instanceof Error ? error.message : String(error))
    }
  }

  async function deleteDeck(req, res, peer) {
    if (reject(req, res, 'POST', peer)) return
    if (!isJsonRequest(req)) {
      sendError(res, 415, 'unsupported-media-type', 'content-type must be application/json')
      return
    }
    try {
      const body = await readJsonBody(req)
      const id = typeof body?.id === 'string' ? body.id.trim() : ''
      if (!ID_PATTERN.test(id)) {
        sendError(res, 400, 'invalid-id', 'id 格式不合法（只能是小写字母、数字、-、_，最长 64 字符）。')
        return
      }
      const result = deleteUserDeck(id, dirs.userDir)
      if (result.ok) {
        sendJson(res, 200, result)
        return
      }
      sendError(res, result.code === 'not-found' ? 404 : 400, result.code ?? 'delete-failed', result.message)
    } catch (error) {
      sendError(res, 400, 'invalid-body', error instanceof Error ? error.message : String(error))
    }
  }

  return { getDecks, deleteDeck }
}

function toolRender(_args, value) {
  return [{ type: 'text', text: String(value?.message ?? '') }]
}

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    message: { type: 'string' },
  },
  required: ['ok', 'message'],
  additionalProperties: true,
}

const LIST_TOOL_LABEL = 'dsh-quiz: quiz_list_decks'
const SAVE_TOOL_LABEL = 'dsh-quiz: quiz_save_deck'
const DELETE_TOOL_LABEL = 'dsh-quiz: quiz_delete_deck'

/** Build the three deck tools against one store (dirs are injectable for tests). */
function createDeckTools({ userDir } = {}) {
  const dirs = { userDir }
  const listDeckTool = {
    name: 'quiz_list_decks',
    description: '列出「刷题场」里现有的题集（全部是用户/agent 创建的）。为复习内容出题前先调用它，'
      + '避免重复创建同 id 的题集。',
    parameters: { type: 'object', properties: {} },
    output: { schema: OUTPUT_SCHEMA, render: toolRender },
    async execute() {
      const { decks, errors } = loadDecks(dirs)
      const lines = decks.map((deck) => `- ${deck.id}｜${deck.subject}｜${deck.title}`
        + `（${deck.questions.length} 题）`)
      const message = decks.length === 0
        ? '还没有题集。'
        : `共 ${decks.length} 套题集：\n${lines.join('\n')}`
          + (errors.length > 0 ? `\n\n有 ${errors.length} 个文件未通过校验：\n${errors.slice(0, 5).join('\n')}` : '')
      return {
        ok: true,
        message,
        decks: decks.map(deckSummary),
        errors,
      }
    },
  }

  const saveDeckTool = {
    name: 'quiz_save_deck',
    description: '把一套复习题保存进「刷题场」，用户在侧边栏的刷题场页面即可逐题练习、看逐步手算解析。'
      + '适用于任意学科：先根据当前复习内容（讲义、错题、对话里讲过的知识）设计题目，'
      + '自己把答案和中间量全部算对，再用本工具保存。同 id 会覆盖旧题集；'
      + '插件不预置内置题集，所有题集都可以在页面里删除。\n\n'
      + DECK_SCHEMA_HINT,
    parameters: {
      type: 'object',
      properties: {
        deck: {
          type: 'string',
          description: '完整的题集 JSON 字符串（不是对象），结构见工具描述。',
        },
      },
      required: ['deck'],
    },
    output: { schema: OUTPUT_SCHEMA, render: toolRender },
    async execute(args) {
      const raw = typeof args?.deck === 'string' ? args.deck : ''
      if (!raw.trim()) {
        return { ok: false, code: 'invalid-argument', message: 'deck 不能为空，需要完整的题集 JSON 字符串。' }
      }
      let parsed
      try {
        parsed = JSON.parse(raw)
      } catch (error) {
        return {
          ok: false,
          code: 'invalid-json',
          message: `deck 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`,
        }
      }
      const result = normalizeDeck(parsed)
      if (result.errors.length > 0) {
        return {
          ok: false,
          code: 'invalid-deck',
          message: `题集校验失败，未写入：\n${result.errors.slice(0, 12).map((line) => `- ${line}`).join('\n')}`,
          errors: result.errors.slice(0, 20),
        }
      }
      let saved
      try {
        saved = saveDeckFile(result.deck, userDir)
      } catch (error) {
        if (error instanceof DeckSizeError) {
          return { ok: false, code: 'deck-too-large', message: `题集未写入：${error.message}`, limit: error.limit, bytes: error.bytes }
        }
        return {
          ok: false,
          code: 'write-failed',
          message: `保存失败：${error instanceof Error ? error.message : String(error)}`,
        }
      }
      return {
        ok: true,
        message: `已保存题集「${result.deck.title}」（${result.deck.questions.length} 题，`
          + `${formatBytes(saved.bytes)}）到 ${saved.path}。`
          + '打开侧边栏的刷题场即可练习；页面里点「刷新题集」可立即看到新题集。',
        id: result.deck.id,
        path: saved.path,
        bytes: saved.bytes,
        questionCount: result.deck.questions.length,
      }
    },
  }

  const deleteDeckTool = {
    name: 'quiz_delete_deck',
    description: '删除一套用户创建的题集（按 id）。插件不预置内置题集，所有题集都由用户/agent 创建。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '要删除的题集 id（quiz_list_decks 返回的 id）' },
      },
      required: ['id'],
    },
    output: { schema: OUTPUT_SCHEMA, render: toolRender },
    async execute(args) {
      const id = typeof args?.id === 'string' ? args.id.trim() : ''
      return deleteUserDeck(id, userDir)
    },
  }

  return { listDeckTool, saveDeckTool, deleteDeckTool }
}

export function apply(ctx, options = {}) {
  const store = {
    userDir: options.userDir ?? USER_DIR,
  }
  const { listDeckTool, saveDeckTool, deleteDeckTool } = createDeckTools(store)

  // `connection` is DSH's trust fence (Host/Origin + browser session).  Do not
  // serve or delete decks on a route that has not passed it (C1).
  ctx.inject(['webServer', 'connection'], (webCtx) => {
    const connection = Reflect.get(webCtx, 'connection')
    const routes = createDeckRoutes({ connection, store })
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: ROUTE,
      auth: 'required',
      handler: routes.getDecks,
    }), 'dsh-quiz: deck route')

    // UI remove: delete one user deck from the Web page.
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: DELETE_ROUTE,
      auth: 'required',
      handler: routes.deleteDeck,
    }), 'dsh-quiz: deck delete route')

    // The Mermaid runtime is lazy-loaded by the client only when a deck has a
    // ```mermaid fence; serving it from the package keeps the panel offline.
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: MERMAID_ROUTE,
      handler: createMermaidRoute().handler,
    }), 'dsh-quiz: mermaid runtime route')
  })

  ctx.inject(['skills'], (skillCtx) => {
    skillCtx.effect(() => skillCtx.skills.register({
      name: SKILL_NAME,
      description: SKILL_DESCRIPTION,
      whenToUse: SKILL_WHEN_TO_USE,
      source: 'custom',
      invocation: { modelInvocable: true, userInvocable: true },
      content: skillBody(),
    }), 'dsh-quiz: deck authoring skill')
  })

  ctx.inject(['tools'], (toolCtx) => {
    toolCtx.effect(() => toolCtx.tools.register(listDeckTool), LIST_TOOL_LABEL)
    toolCtx.effect(() => toolCtx.tools.register(saveDeckTool), SAVE_TOOL_LABEL)
    toolCtx.effect(() => toolCtx.tools.register(deleteDeckTool), DELETE_TOOL_LABEL)
  })
}

/**
 * Test-only surface.  Not part of the plugin contract and not re-exported by
 * `exports` in package.json; `test/` drives these with temp dirs and stub
 * requests so the security/size/normalization contracts stay regression-tested.
 */
export const __internal = {
  LIMITS,
  MAX_DECK_BYTES,
  ID_PATTERN,
  DIAGNOSIS_CATEGORIES,
  DIAGNOSIS_ID_PATTERN,
  normalizeDeck,
  readDeckFile,
  saveDeckFile,
  serializeDeck,
  deleteUserDeck,
  loadDecks,
  decksIn,
  createDeckRoutes,
  createMermaidRoute,
  createDeckTools,
  trustRejection,
  isJsonRequest,
  formatBytes,
  DeckSizeError,
  skillBody,
}
