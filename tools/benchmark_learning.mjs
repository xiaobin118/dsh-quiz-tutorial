// Local synthetic benchmark. Never reads a learner's data or uses the network.
import assert from 'node:assert/strict'
import { loadClient, makeAttempt, sampleDeck, sampleQuestion } from '../test/learning-helpers.mjs'

const { call } = loadClient()
const now = 1700000000000
const course = { id: 'os', materials: [], deckIds: ['deck-a'] }
const knowledgeGraph = [{ id: 'mutex', prerequisites: ['atomic'] }, { id: 'atomic' }]
const questions = knowledgeGraph.map(({ id }) => sampleQuestion({ id, knowledgeIds: [id], variant: { type: 'transfer' } }))
const decks = [sampleDeck({ questions, knowledgeGraph })]
const plan = { ...call('emptyCurriculum', 'os'), revision: 1, objectives: [
  { id: 'z', title: 'Mutex', knowledgeId: 'mutex', activity: 'tutorial', materialId: null, state: 'pending' },
] }
const tutorial = { ok: true, events: [], sessions: [] }

function measure(fn) {
  for (let i = 0; i < 3; i++) fn()
  const samples = Array.from({ length: 9 }, () => {
    const start = performance.now()
    fn()
    return Number((performance.now() - start).toFixed(2))
  }).sort((a, b) => a - b)
  return { medianMs: samples[4], maxMs: samples.at(-1) }
}

for (const count of [0, 1240]) {
  const events = Array.from({ length: count }, (_, i) => call('toQuizAttemptEvent', makeAttempt({
    id: 'a' + i, questionId: 'q' + i, knowledgeIds: ['mutex'], submittedAt: now - i * 1000,
  })))
  const raw = JSON.stringify({ schemaVersion: 2, events })
  const parse = () => call('parseHistory', raw)
  const history = parse()
  assert.equal(history.attempts.length, count)
  const input = { course, decks, plan, history, now, progress: null, tutorial }
  const project = () => call('projectTeaching', input)
  assert.equal(project().decision.selected?.knowledgeId, 'atomic')
  console.log(JSON.stringify({ node: process.version, count, bytes: Buffer.byteLength(raw),
    parseHistory: measure(parse), projectTeaching: measure(project) }))
}
