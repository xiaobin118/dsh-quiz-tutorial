import assert from 'node:assert/strict'
import test from 'node:test'
import { apply, __internal } from '../index.js'
import { stubContext, tempDirs } from './helpers.mjs'

function registered(t) {
  const dirs = tempDirs()
  t.after(dirs.cleanup)
  const { ctx, tools } = stubContext()
  apply(ctx, { userDir: dirs.userDir })
  return tools
}

test('registered tools keep their string arguments and concise model-facing guidance', t => {
  const tools = registered(t)
  assert.deepEqual(tools.map(tool => tool.name), ['quiz_list_decks', 'quiz_save_deck', 'quiz_delete_deck'])
  const [, save, remove] = tools
  for (const [tool, key] of [[save, 'deck'], [remove, 'id']]) {
    const { description } = tool.parameters.properties[key]
    assert.ok(description)
    assert.deepEqual(tool.parameters, { type: 'object', properties: { [key]: { type: 'string', description } },
      required: [key] })
  }
  assert.match(save.parameters.properties.deck.description, /JSON 字符串/)
  assert.match(save.description, /quiz_list_decks/)
  assert.match(save.description, /同 id.*覆盖/)
  assert.match(remove.parameters.properties.id.description, /quiz_list_decks/)
  const chars = [save, remove].reduce((n, tool) => n + tool.description.length
    + Object.values(tool.parameters.properties).reduce((sum, arg) => sum + arg.description.length, 0), 0)
  // Count the actual registered text, including argument descriptions. The
  // previous save and delete tools used 3,278 characters before JSON transport escaping.
  assert.ok(chars <= 1650, 'registered tool text length ' + chars)
})

test('save guidance keeps answer rules, optional metadata, provenance and quality checks discoverable', t => {
  const [, { description }] = registered(t)
  for (const token of [
    '0 基', '二选一', '2–6', '512 KiB', '矩形', '复算', '错因', 'LaTeX', '$...$', '$$...$$',
    'courseId', 'citation', 'materialId', 'startLine', 'endLine', 'sha256', '真实行号', '路径',
    'inputs', 'scalar', 'matrices', 'conditions', 'level', 'formula', 'pitfall',
    'knowledgeIds', 'knowledgeGraph', 'prerequisites', '自环', 'diagnosis', 'knowledgeId', 'category',
    'variantFamilyId', 'variant', 'source', 'deckId', 'questionId', 'questionVersion', 'verificationTargets',
    __internal.ID_PATTERN.source, __internal.DIAGNOSIS_ID_PATTERN.source, __internal.QUESTION_VERSION_PATTERN.source,
    ...__internal.DIAGNOSIS_CATEGORIES, ...__internal.QUESTION_VARIANT_TYPES,
  ]) assert.ok(description.includes(token), token)
})

test('the advertised JSON works as-is through normalization and registered save, list and delete', async t => {
  const [list, save, remove] = registered(t)
  const json = save.description.match(/^\{.*"questions".*\}$/m)?.[0]
  assert.ok(json, 'provide one complete JSON deck on its own line')
  const raw = JSON.parse(json)
  const { deck, errors } = __internal.normalizeDeck(raw)
  assert.deepEqual(errors, [])
  const [question] = deck.questions
  assert.ok(Number.isInteger(question.answer))
  assert.ok(!('answers' in question))
  assert.ok(question.options.every((option, i) => i === question.answer || option.note))
  assert.equal((await save.execute({ deck: json })).ok, true)
  assert.deepEqual((await list.execute()).decks.map(item => item.id), [deck.id])
  raw.questions[0].answers = [0, 1]
  assert.equal((await save.execute({ deck: JSON.stringify(raw) })).code, 'invalid-deck')
  assert.equal((await remove.execute({ id: deck.id })).ok, true)
})

test('a multiple-answer matrix exercise preserves the optional fields in the short guide', () => {
  const matrix = [[1, 1], [0, 1]]
  const identity = [[1, 0], [0, 1]]
  const raw = {
    id: 'commute', title: '矩阵交换性', subject: '线性代数', courseId: 'algebra',
    notes: [{ title: '交换性', body: '比较两个乘法顺序的结果。', citation: { materialId: 'notes', startLine: 1, endLine: 2 } }],
    knowledgeGraph: [{ id: 'matrix.commute', prerequisites: ['matrix.product'] }],
    questions: [{
      topic: '矩阵交换性', prompt: '哪些矩阵与 $A$ 可交换？', inputs: [{ label: 'A', matrix }],
      options: [
        { kind: 'matrix', matrix },
        { kind: 'matrix', matrix: [[1, 0], [0, 0]], note: '左乘保留首行，右乘保留首列，结果不同。',
          diagnosis: { id: 'matrix.order', category: 'condition' } },
        { kind: 'matrix', matrix: identity },
      ],
      answers: [2, 0], steps: [{ title: '验证乘积', body: '$A$ 与自身可交换。左右乘单位矩阵均得到 $A$。',
        matrices: [{ label: '$AI=IA$', matrix }] }],
      knowledgeIds: ['matrix.commute'], variantFamilyId: 'commute', variant: { type: 'structural',
        source: { deckId: 'product', questionId: 'q1', questionVersion: 'qfv1:0123456789abcdef' } },
      verificationTargets: ['matrix.order'],
    }],
  }
  const { deck, errors } = __internal.normalizeDeck(raw)
  assert.deepEqual(errors, [])
  const [question] = deck.questions
  assert.deepEqual(question.answers, [0, 2])
  assert.ok(!('answer' in question))
  for (const key of ['inputs', 'options', 'steps', 'knowledgeIds', 'variantFamilyId', 'variant', 'verificationTargets']) {
    assert.deepEqual(question[key], raw.questions[0][key])
  }
  assert.deepEqual(deck.notes, raw.notes)
  assert.deepEqual(deck.knowledgeGraph, raw.knowledgeGraph)
})
