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
 *
 * v1.3 adds optional question-level variant/verification metadata.  It is a
 * validation-only extension: the three routes, three tools and one skill
 * registration above are unchanged, and no new host surface is introduced.
 */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dataRoot, storagePath } from '../../shared/host/storage.js'
import { readJsonBody, sendJson, sendError, trustRejection, isJsonRequest, guarded } from '../../shared/host/http.js'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PACKAGE_DIR = fileURLToPath(new URL('../../', import.meta.url))
function defaultDir() {
  return storagePath(dataRoot, 'dsh-quiz/decks')
}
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
const QUESTION_VARIANT_TYPES = new Set([
  'original',
  'parameter',
  'structural',
  'counterexample',
  'inverse',
  'transfer',
])
const QUESTION_VERSION_PATTERN = /^qfv1:[0-9a-f]{16}$/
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
  knowledgeNodes: 200,
  knowledgeLabel: 100,
  prerequisites: 20,
  variantFamilyId: 80,
  verificationTargets: 20,
})

const DECK_SCHEMA_HINT = String.raw`单选示例（除 note 外字段必填）
{"id":"root","title":"求根","subject":"数学","questions":[{"topic":"算术平方根","prompt":"$\\sqrt{9}$ 等于几？","options":[{"kind":"text","text":"$-3$","note":"算术平方根非负。"},{"kind":"text","text":"$3$"}],"answer":1,"steps":[{"title":"验算","body":"$3^2=9$ 且 $3>0$。"}]}]}
题集≤512 KiB，id 匹配 ${ID_PATTERN.source}。questions 1–100 题，每题 options 2–6 个不同选项，steps 1–40 步。答案二选一，0 基整数下标，单选 answer，多选 answers 数组（至少 2 个不同有效下标，自动升序）。
先列考点，独立复算答案与中间量，分步推导。错项逐个用 note 写错因，正确项避免偏长、含糊或位置固定。
公式写法（硬性）遵循 KaTeX，用 LaTeX 单行 $...$ 或独立 $$...$$，JSON 内反斜杠双写。禁裸上下标、Unicode 数学符号、HTML 和远程资源。
以下可选，? 表示可省，[] 表示数组。
题集可加 description、courseId（仅用户指定的已有课程）、notes[{title,body,citation?}]。citation 仅含 {materialId,startLine,endLine,sha256?}，只用已知材料 ID 和真实行号（从 1 起，≤200 行），不传路径。
题目可加唯一 id≤64 字、level≤20 字、conditions、formula、pitfall、inputs[{label,matrix 或 scalar}]。矩阵选项用 {kind:"matrix",matrix,note?}，每步可加 matrices[{label?,matrix}]。矩阵为非空矩形数字数组，行列各≤12。
知识点、误区、家族用稳定 ID ${DIAGNOSIS_ID_PATTERN.source}。题集 knowledgeGraph[{id,label?,prerequisites?}] 仅此三字段，≤200 节点，label 单行纯文本≤100 字，先修 ID 数组≤20 项，可跨题集。节点与各先修列表内不得重复，禁自环及其他环。
题目 knowledgeIds[知识点 ID]、verificationTargets[待验证误区 ID] 各≤20 项，自动去重。验证目标不推断，不代表作答记录。错项可加 diagnosis {id,knowledgeId?,label?,category?}，label≤200 字，category 限 ${[...DIAGNOSIS_CATEGORIES].join('/')}。
题目 variantFamilyId 仅标家族。variant {type,source?} 无默认类型，type 限 ${[...QUESTION_VARIANT_TYPES].join('/')}。source 为来源快照 {deckId,questionId,questionVersion?}，沿用题集和题目 id 规则，版本匹配 ${QUESTION_VERSION_PATTERN.source}，不校验来源是否仍存在。`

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

/**
 * Optional v1.3 variant metadata.  `type` is explicit and never inferred from
 * `variantFamilyId`; `source` is an informational provenance snapshot (the
 * Host cannot verify that the referenced deck/question still exists).
 */
function normalizeVariant(raw, path, errors) {
  if (raw === undefined) return undefined
  const at = `${path}.variant`
  if (!isRecord(raw)) {
    errors.push(`${at} 必须是对象`)
    return undefined
  }
  const type = typeof raw.type === 'string' ? raw.type.trim() : ''
  if (!type) errors.push(`${at}.type 不能为空`)
  else if (!QUESTION_VARIANT_TYPES.has(type)) {
    errors.push(`${at}.type 只能是 ${[...QUESTION_VARIANT_TYPES].join(' / ')}`)
  }
  let source
  if (raw.source !== undefined) {
    const sourceAt = `${at}.source`
    if (!isRecord(raw.source)) {
      errors.push(`${sourceAt} 必须是对象`)
    } else {
      const rawSource = raw.source
      let valid = true
      const deckId = typeof rawSource.deckId === 'string' ? rawSource.deckId.trim() : ''
      if (!deckId) {
        errors.push(`${sourceAt}.deckId 不能为空`)
        valid = false
      } else if (!ID_PATTERN.test(deckId)) {
        errors.push(`${sourceAt}.deckId 必须匹配 ^[a-z0-9][a-z0-9_-]{0,63}$（最长 64 字符）`)
        valid = false
      }
      const questionId = typeof rawSource.questionId === 'string' ? rawSource.questionId.trim() : ''
      if (!questionId) {
        errors.push(`${sourceAt}.questionId 不能为空`)
        valid = false
      } else if (questionId.length > LIMITS.questionId) {
        errors.push(`${sourceAt}.questionId 超过 ${LIMITS.questionId} 字符上限（当前 ${questionId.length} 字符）`)
        valid = false
      } else if (CONTROL_CHARS.test(questionId)) {
        errors.push(`${sourceAt}.questionId 含有控制字符`)
        valid = false
      }
      let questionVersion
      if (rawSource.questionVersion !== undefined) {
        questionVersion = typeof rawSource.questionVersion === 'string' ? rawSource.questionVersion.trim() : ''
        if (!questionVersion) {
          errors.push(`${sourceAt}.questionVersion 不能为空（如不需可省略）`)
          valid = false
        } else if (!QUESTION_VERSION_PATTERN.test(questionVersion)) {
          errors.push(`${sourceAt}.questionVersion 必须匹配 ^qfv1:[0-9a-f]{16}$（qfv1: 加 16 位小写十六进制）`)
          valid = false
        }
      }
      if (valid) {
        source = { deckId, questionId, ...(questionVersion ? { questionVersion } : {}) }
      }
    }
  }
  if (!type || !QUESTION_VARIANT_TYPES.has(type)) return undefined
  return { type, ...(source ? { source } : {}) }
}

/**
 * Explicit misconception ids this question is designed to verify.  These are
 * design targets, not the learner's recorded wrong picks; ids are global so
 * the Host only checks format/count/dedup, never whether an option declares
 * them.
 */
function normalizeVerificationTargets(raw, path, errors) {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) {
    errors.push(`${path}.verificationTargets 必须是字符串数组`)
    return []
  }
  if (raw.length > LIMITS.verificationTargets) {
    errors.push(`${path}.verificationTargets 最多 ${LIMITS.verificationTargets} 个`)
    return []
  }
  const out = []
  for (let i = 0; i < raw.length; i += 1) {
    const at = `${path}.verificationTargets[${i + 1}]`
    const value = typeof raw[i] === 'string' ? raw[i].trim() : ''
    if (!value) {
      errors.push(`${at} 不能为空`)
      continue
    }
    if (value.length > LIMITS.diagnosisId) {
      errors.push(`${at} 超过 ${LIMITS.diagnosisId} 字符上限（当前 ${value.length} 字符）`)
      continue
    }
    if (CONTROL_CHARS.test(value)) {
      errors.push(`${at} 含有控制字符`)
      continue
    }
    if (!DIAGNOSIS_ID_PATTERN.test(value)) {
      errors.push(`${at} 必须匹配 ^[a-z0-9][a-z0-9._-]{0,79}$（稳定误区 id，如 kmeans.objective.omit_n）`)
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
    if (note.citation === undefined) {
      out.push({ title, body })
      continue
    }
    const ref = note.citation
    if (!isRecord(ref) || Object.keys(ref).some(k => !['materialId', 'startLine', 'endLine', 'sha256'].includes(k))
      || typeof ref.materialId !== 'string' || !ID_PATTERN.test(ref.materialId)
      || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(ref.materialId)
      || !Number.isSafeInteger(ref.startLine) || !Number.isSafeInteger(ref.endLine)
      || ref.startLine < 1 || ref.startLine > ref.endLine || ref.endLine - ref.startLine >= 200
      || (ref.sha256 !== undefined && (typeof ref.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(ref.sha256)))) {
      errors.push(`${at}.citation 只能引用材料 ID 和 1 到 200 行的区间，可选 SHA-256 摘要`)
      continue
    }
    out.push({ title, body, citation: { ...ref } })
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

/** Validate this deck's graph only. References to nodes outside it are allowed. */
function normalizeKnowledgeGraph(raw) {
  if (raw === undefined) return {}
  if (!Array.isArray(raw) || raw.length > LIMITS.knowledgeNodes) {
    return { error: `knowledgeGraph 必须是数组，最多 ${LIMITS.knowledgeNodes} 个节点` }
  }
  const nodes = new Map()
  const stableId = value => typeof value === 'string' && DIAGNOSIS_ID_PATTERN.test(value.trim())
  for (const [i, entry] of raw.entries()) {
    const at = `knowledgeGraph[${i + 1}]`
    if (!isRecord(entry)) return { error: `${at} 必须是对象` }
    if (Object.keys(entry).some(key => !['id', 'label', 'prerequisites'].includes(key))) {
      return { error: `${at} 只能包含 id、label 和 prerequisites` }
    }
    if (!stableId(entry.id)) return { error: `${at}.id 必须是合法的稳定知识点 id` }
    const id = entry.id.trim()
    if (nodes.has(id)) return { error: `${at}.id 重复：${id}` }
    const node = { id }
    if (entry.label !== undefined) {
      const label = typeof entry.label === 'string' ? entry.label.trim() : ''
      if (!label || label.length > LIMITS.knowledgeLabel || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]|<\/?[a-z!][^>]*>/i.test(label)) {
        return { error: `${at}.label 必须是非空单行纯文本，最多 ${LIMITS.knowledgeLabel} 字符` }
      }
      node.label = label
    }
    if (entry.prerequisites !== undefined) {
      const list = entry.prerequisites
      if (!Array.isArray(list) || list.length > LIMITS.prerequisites) {
        return { error: `${at}.prerequisites 必须是数组，最多 ${LIMITS.prerequisites} 个先修知识点` }
      }
      const seen = new Set()
      for (const [j, value] of list.entries()) {
        const path = `${at}.prerequisites[${j + 1}]`
        if (!stableId(value)) return { error: `${path} 必须是合法的稳定知识点 id` }
        const parent = value.trim()
        if (parent === id) return { error: `${path} 不能依赖自身：${id}` }
        if (seen.has(parent)) return { error: `${path} 重复：${parent}` }
        seen.add(parent)
      }
      node.prerequisites = [...seen]
    }
    nodes.set(id, node)
  }

  // DFS depth is bounded by the 200-node authoring limit. Shared ancestors
  // are legal; only an edge back into the current path closes a cycle.
  const visiting = new Set()
  const done = new Set()
  function cycleAt(id) {
    if (visiting.has(id)) return id
    if (done.has(id) || !nodes.has(id)) return null
    visiting.add(id)
    for (const parent of nodes.get(id).prerequisites ?? []) {
      const cycle = cycleAt(parent)
      if (cycle) return cycle
    }
    visiting.delete(id)
    done.add(id)
    return null
  }
  for (const id of nodes.keys()) {
    const cycle = cycleAt(id)
    if (cycle) return { error: `knowledgeGraph 的先修关系存在环，涉及节点 ${cycle}` }
  }
  return { graph: [...nodes.values()] }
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
  const courseId = typeof raw.courseId === 'string' ? raw.courseId.trim() : ''
  if (raw.courseId !== undefined && !ID_PATTERN.test(courseId)) errors.push('courseId 格式不合法')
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
    const variant = normalizeVariant(question.variant, at, errors)
    const verificationTargets = normalizeVerificationTargets(question.verificationTargets, at, errors)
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
      ...(variant ? { variant } : {}),
      ...(verificationTargets.length > 0 ? { verificationTargets } : {}),
    }
    questions.push(normalized)
  }
  const notes = normalizeNotes(raw.notes, 'deck', errors)
  const { graph, error: graphError } = normalizeKnowledgeGraph(raw.knowledgeGraph)
  if (graphError && options?.ignoreInvalidKnowledgeGraph !== true) errors.push(graphError)
  if (questions.length === 0) errors.push('没有一道题通过校验')
  if (errors.length > 0) return { errors }
  return {
    errors: [],
    ...(graphError ? { graphWarning: graphError } : {}),
    deck: {
      version: 1,
      id,
      title,
      subject,
      description,
      notes,
      ...(courseId ? { courseId } : {}),
      ...(graph ? { knowledgeGraph: graph } : {}),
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
  const stat = lstatSync(path)
  if (!stat.isFile()) throw new Error('仅支持普通题集文件')
  if (stat.size > MAX_DECK_BYTES) {
    throw new Error(`文件为 ${formatBytes(stat.size)}，超过 ${formatBytes(MAX_DECK_BYTES)} 上限，未加载`)
  }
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
      const result = normalizeDeck(readDeckFile(path), {
        allowLegacyKnowledgeIds: true,
        ignoreInvalidKnowledgeGraph: true,
      })
      if (result.errors.length > 0) {
        errors.push(`${source}/${name}: ${result.errors.slice(0, 3).join('；')}`)
        continue
      }
      const expected = `${result.deck.id}.json`
      if (name !== expected) {
        errors.push(`${source}/${name}: 文件名必须与题集 id 一致（应命名为 ${expected}），已跳过该文件`)
        continue
      }
      if (result.graphWarning) errors.push(`${source}/${name}: ${result.graphWarning}，已忽略知识图谱并保留题目`)
      decks.set(result.deck.id, { ...result.deck, source, fileName: name })
    } catch (error) {
      errors.push(`${source}/${name}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
}

/** Read the user's deck directory.  There are no built-in decks. */
function loadDecks(options = {}) {
  const userDir = options.userDir ?? defaultDir()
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
    ...(deck.courseId ? { courseId: deck.courseId } : {}),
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
function saveDeckFile(deck, dir = defaultDir()) {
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

function deleteUserDeck(id, dir = defaultDir()) {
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
  const handlers = deckHandlers(store)
  return {
    getDecks: guarded(connection, 'GET', handlers.getDecks),
    deleteDeck: guarded(connection, 'POST', handlers.deleteDeck),
  }
}

function deckHandlers(dirs) {
  function getDecks(req, res, peer) {
    try {
      const { decks, errors } = loadDecks(dirs)
      sendJson(res, 200, { ok: true, decks, errors })
    } catch (error) {
      sendError(res, 500, 'internal', error instanceof Error ? error.message : String(error))
    }
  }

  async function deleteDeck(req, res, peer) {
    if (!isJsonRequest(req)) {
      sendError(res, 415, 'unsupported-media-type', 'content-type must be application/json')
      return
    }
    try {
      const body = await readJsonBody(req)
      // The owner connection can end while the request body is streaming.
      if (peer?.signal?.aborted) return sendError(res, 401, 'unauthenticated', 'Session ended')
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
function createDeckTools(dirs = {}) {
  const listDeckTool = {
    name: 'quiz_list_decks',
    description: '出题前传 id 查重，已占用须确认后才能覆盖。仅浏览题集时无参列出全部。',
    parameters: { type: 'object', additionalProperties: false, properties: {
      id: { type: 'string', description: '拟保存的题集 id，仅检查占用。' },
    } },
    output: { schema: OUTPUT_SCHEMA, render: toolRender },
    async execute(args = {}) {
      if (!isRecord(args) || Object.keys(args).some(key => key !== 'id')) {
        return { ok: false, message: '请传入 {id} 查重，或传 {} 浏览。' }
      }
      // One metadata lookup, even for a large library. Unreadable decks,
      // directories and dangling symlinks still occupy the proposed path.
      if (Object.hasOwn(args, 'id')) {
        const { id } = args
        if (typeof id !== 'string' || !ID_PATTERN.test(id)) return { ok: false, message: '题集 id 格式不合法。' }
        try {
          lstatSync(join(dirs.userDir ?? defaultDir(), id + '.json'))
          return { ok: true, occupied: true, message: id + ' 已占用，勿擅自覆盖。' }
        } catch (error) {
          if (error?.code === 'ENOENT') return { ok: true, occupied: false, message: id + ' 当前未占用。' }
          return { ok: false, message: '无法确认占用情况，请暂停保存。' }
        }
      }
      const { decks, errors } = loadDecks(dirs)
      const lines = decks.map((deck) => `- ${deck.id}｜${deck.subject}｜${deck.title}`
        + `（${deck.questions.length} 题）`)
      const message = decks.length === 0
        ? (errors.length ? `有 ${errors.length} 个文件未通过校验，保存前请按 id 查重。` : '还没有题集。')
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
    description: '保存刷题场练习与解析。先用 quiz_list_decks 查重，同 id 覆盖旧题集。\n'
      + DECK_SCHEMA_HINT,
    parameters: {
      type: 'object',
      properties: {
        deck: {
          type: 'string',
          description: '完整题集的 JSON 字符串。',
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
        saved = saveDeckFile(result.deck, dirs.userDir)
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
    description: '按 id 删除一套刷题场题集。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'quiz_list_decks 返回的题集 id。' },
      },
      required: ['id'],
    },
    output: { schema: OUTPUT_SCHEMA, render: toolRender },
    async execute(args) {
      const id = typeof args?.id === 'string' ? args.id.trim() : ''
      return deleteUserDeck(id, dirs.userDir)
    },
  }

  return { listDeckTool, saveDeckTool, deleteDeckTool }
}

export function activateQuiz({ registerTool, registerSkill, registerRoute, storage }) {
  const store = { get userDir() { return storage() } }
  const tools = createDeckTools(store)
  const handlers = deckHandlers(store)
  registerRoute(ROUTE, 'GET', handlers.getDecks)
  registerRoute(DELETE_ROUTE, 'POST', handlers.deleteDeck)
  registerRoute(MERMAID_ROUTE, 'GET', createMermaidRoute().handler, { asset: true })
  registerSkill({
    name: SKILL_NAME, description: SKILL_DESCRIPTION, whenToUse: SKILL_WHEN_TO_USE,
    source: 'custom', invocation: { modelInvocable: true, userInvocable: true }, content: skillBody(),
  })
  registerTool(tools.listDeckTool, LIST_TOOL_LABEL)
  registerTool(tools.saveDeckTool, SAVE_TOOL_LABEL)
  registerTool(tools.deleteDeckTool, DELETE_TOOL_LABEL)
  return { readDecks: () => loadDecks(store) }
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
  QUESTION_VARIANT_TYPES,
  QUESTION_VERSION_PATTERN,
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
