import assert from 'node:assert/strict'
import test from 'node:test'
import { loadClient, sampleDeck, sampleQuestion, NOW } from './learning-helpers.mjs'

const client = loadClient()
const call = client.callJson
test('lab catalogue maps only supported topics and preserves course and skill boundaries', () => {
  for (const [skill, id] of [['os.lru', 'replacement'], ['fifo', 'replacement'], ['vm-tlb', 'tlb'],
    ['tlb', 'tlb'], ['os.translate', 'coding'], ['vm.translate', 'coding'], ['nlp.translate', null], ['translate', null], ['notlb', null], ['os.mutex', null], [null, null]]) {
    assert.equal(call('labForTopic', skill), id)
  }
  for (const language of ['zh', 'en']) {
    const t = key => client.run(language)[key]
    for (const id of ['replacement', 'tlb', 'coding']) {
      const task = client.call('labDescriptor', id, 'os', 'vm.tlb', t)
      assert.equal(task.courseId, 'os')
      assert.equal(task.id, id)
      assert.equal(task.version, 1)
      assert.equal(task.knowledgeIds.includes('vm.tlb'), id === 'tlb')
      for (const key of ['goal', 'question', 'reference', 'source']) assert.ok(task[key]?.length)
      for (const key of ['steps', 'hints', 'prerequisites']) assert.ok(task[key].every(Boolean) && task[key].length)
      assert.ok(Object.keys(task.limits).length)
    }
  }
})

test('policy and study plan route a supported lab without promoting unsupported experiments', () => {
  const course = { id: 'os', deckIds: ['deck-a'] }
  for (const skill of ['os.tlb', 'os.translate', 'os.fifo', 'os.mutex', 'nlp.translate']) {
    const deck = sampleDeck({ questions: [sampleQuestion({ id: 'example', knowledgeIds: [skill], variant: { type: 'transfer' } })] })
    const plan = { ...call('emptyCurriculum', course.id), revision: 1, objectives: [
      { id: 'goal', title: 'Explore', knowledgeId: skill, state: 'pending', activity: 'lab', materialId: null },
    ] }
    const input = { course, plan, decks: [deck], history: call('parseHistory', null), now: NOW, progress: null }
    const expected = ['os.fifo', 'os.tlb', 'os.translate'].includes(skill)
    const { items, daily } = call('buildDailyCurriculum', input)
    assert.equal(items[0].available, expected)
    assert.equal(daily.length, Number(expected))
    const decision = call('decideTeaching', input)
    assert.equal(decision.selected?.action, expected ? 'experiment' : undefined)
    if (!expected) assert.deepEqual(decision.candidates[0].exclusions, ['topic'])
    plan.objectives[0].state = 'verify'
    assert.equal(call('decideTeaching', input).selected.action, 'quiz')
  }
})
