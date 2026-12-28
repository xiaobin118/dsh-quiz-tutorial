import assert from 'node:assert/strict'
import test from 'node:test'
import { DAY, deepFreeze, loadClient, makeAttempt, NOW, sampleDeck, sampleQuestion } from './learning-helpers.mjs'

const { call, context, memory } = loadClient()
const course = { id: 'os', deckIds: ['deck-a', 'deck-b'] }
const fresh = sampleQuestion({ id: 'new', knowledgeIds: ['mutex'], variant: { type: 'transfer' } })
const deck = sampleDeck({ questions: [fresh], knowledgeGraph: [{ id: 'atomic' }, { id: 'mutex' }] })
const attempt = (extra = {}) => makeAttempt({ knowledgeIds: ['mutex'], submittedAt: NOW - DAY, ...extra })
const study = ({ decks = [deck], attempts = [], history = { attempts, events: [] }, progress = null, now = NOW } = {}) =>
  call('courseGraphStudy', deepFreeze(course), deepFreeze(decks), deepFreeze(history), deepFreeze(progress), now).byId
const empty = { independent: 0, success: 0, due: false, target: null }
const plain = value => JSON.parse(JSON.stringify(value))

test('one read-only replay supplies all current graph topics, including manual-only steps', t => {
  const before = { ...memory.stats }
  const other = sampleDeck({ id: 'deck-b', questions: [
    sampleQuestion({ id: 'b', knowledgeIds: ['legacy'], verificationTargets: ['gap'] }),
    sampleQuestion({ id: 'c', knowledgeIds: ['basic'] }),
    sampleQuestion({ id: 'd', knowledgeIds: ['basic', 'atomic'], variant: { type: 'inverse' } }),
  ] })
  const attempts = [attempt(), attempt({ id: 'repeat', submittedAt: NOW - 5 }),
    attempt({ id: 'old', questionId: 'old', knowledgeIds: ['removed'] }),
    attempt({ id: 'miss', questionId: 'first', deckId: 'deck-b', knowledgeIds: ['legacy'],
      selected: [1], isCorrect: false })]
  const replay = t.mock.method(context, 'replayQuizStudy')
  const rows = study({ decks: [deck, other], attempts })
  assert.equal(replay.mock.callCount(), 1)
  assert.equal(rows.size, 4)
  assert.deepEqual(plain(rows.get('mutex')), { independent: 1, success: 1, due: true,
    target: { deckId: 'deck-a', questionId: 'new', version: call('questionVersion', fresh) } })
  assert.deepEqual(plain(rows.get('legacy')), { independent: 1, success: 0, due: false,
    target: { deckId: 'deck-b', questionId: 'b', version: call('questionVersion', other.questions[0]) } })
  for (const id of ['atomic', 'basic']) assert.deepEqual(plain(rows.get(id)), empty)
  assert.deepEqual(memory.stats, before)
})

test('due dates follow independent evidence even when the only available question is exhausted', () => {
  const attempts = [attempt({ questionId: 'new' })]
  for (const [now, due] of [[NOW - 1, false], [NOW, true], [NOW + DAY, true]]) {
    assert.deepEqual(plain(study({ attempts, now }).get('mutex')), { ...empty, independent: 1, success: 1, due })
  }
  const exposed = [attempt({ knowledgeIds: ['atomic', 'mutex'], variantFamilyId: 'shared' }),
    attempt({ id: 'second', questionId: 'new', variantFamilyId: 'shared', submittedAt: NOW - DAY + 1 })]
  assert.deepEqual(plain(study({ attempts: exposed }).get('mutex')), empty)
})

test('reassigned, ambiguous or revised items cannot reuse the original target', () => {
  const target = study().get('mutex').target
  const moved = { ...deck, courseId: 'different' }
  const unassigned = { ...deck, id: 'unassigned', courseId: 'os' }
  for (const decks of [[moved], [unassigned], [deck, moved], [deck, deck],
    [{ ...deck, questions: [fresh, fresh] }], [{ ...deck, questions: [] }],
    [{ ...deck, questions: [{ ...fresh, knowledgeIds: ['atomic'] }] }]]) {
    assert.equal(!!study({ decks }).get('mutex')?.target, false)
  }
  const revised = [{ ...deck, questions: [{ ...fresh, prompt: 'Revised' }] }]
  assert.equal(call('teacherTargetCurrent', revised, target), false)
  assert.equal(call('teacherTargetCurrent', revised, study({ decks: revised }).get('mutex').target), true)
  const foreign = [{ ...deck, id: 'deck-b', courseId: 'different' }, unassigned]
  const attempts = foreign.map(({ id }) => attempt({ id, deckId: id }))
  assert.deepEqual(plain(study({ decks: [deck, ...foreign], attempts }).get('mutex')), { ...empty, target: plain(target) })
})

test('incomplete history, unknown Quiz schemas, saved answers, mistakes and ratings block new practice', () => {
  const seen = call('toQuizAttemptEvent', attempt({ questionId: 'new' }))
  const parse = (...events) => call('parseHistory', JSON.stringify({ schemaVersion: 2, events }))
  const rating = { id: 'rating', timestamp: NOW, type: 'quiz.quality', source: 'quiz', subject: 'os',
    knowledgeIds: ['mutex'], schemaVersion: 1, payload: { deckId: 'deck-a', questionId: 'new',
      questionVersion: call('questionVersion', fresh), rating: 'clear' } }
  for (const history of [null, { status: 'unavailable', attempts: [], events: [] }, parse(seen, seen),
    parse({}), parse({ ...seen, payload: {} }), parse({ ...seen, schemaVersion: 99 }),
    parse({ ...rating, schemaVersion: 99 })]) {
    assert.equal(study({ history }).size, 0)
  }
  for (const progress of [false, { v: 99 }, { answers: { 'deck-a': 'bad' } }]) {
    assert.equal(study({ progress }).size, 0)
  }
  for (const input of [{ attempts: [attempt({ questionId: 'new', submittedAt: NOW + 1 })] },
    { progress: { answers: { 'deck-a': { new: 0 } } } },
    { progress: { mistakes: { 'deck-a::new': {} } } }, { history: parse(rating) }]) {
    assert.deepEqual(plain(study(input).get('mutex')), empty)
  }
})
