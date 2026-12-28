import assert from 'node:assert/strict'
import test from 'node:test'
import { __internal } from '../index.js'

const skill = __internal.skillBody()

test('the complete quiz skill stays compact and distinguishes targeted requests from full sets', () => {
  // The previous instructions used 13,712 characters. Length is a local
  // regression metric independent of the model and its tokenizer.
  assert.ok(skill.length <= 7000, `quiz skill length: ${skill.length}`)
  assert.match(skill, /用户指定题数优先/)
  assert.match(skill, /单题验证.*1 题/)
  assert.match(skill, /独立复习.*知识点各出 1 题/)
  assert.match(skill, /查重失败暂停保存/)
  assert.match(skill, /先问更新还是另建/)
  assert.match(skill, /独立复习必须换结构.*variant\.type/)
  assert.match(skill, /整卷默认 15–20 题/)
})

test('the quiz skill demonstrates a valid lookup id and a cross-deck prerequisite', () => {
  const lookup = JSON.parse(skill.match(/quiz_list_decks\((\{.*?\})\)/)[1])
  assert.deepEqual(Object.keys(lookup), ['id'])
  assert.match(lookup.id, __internal.ID_PATTERN)
  const example = JSON.parse(skill.match(/```json\n([\s\S]*?)```/)[1])
  const graph = JSON.parse(skill.match(/`knowledgeGraph`.*?`(\[.*?\])`/)[1])
  const { deck, errors } = __internal.normalizeDeck({ ...example, knowledgeGraph: graph })
  assert.deepEqual(errors, [])
  assert.deepEqual(deck.knowledgeGraph, graph)
  const declared = new Set(graph.map(node => node.id))
  assert.ok(graph.some(node => node.prerequisites?.some(id => !declared.has(id))))
})
