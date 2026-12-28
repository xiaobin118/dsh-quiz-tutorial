import test from 'node:test'
import assert from 'node:assert/strict'
import { deepFreeze, loadClient } from './learning-helpers.mjs'

const { callJson: call, memory } = loadClient()
const id = 'peer-123'
const draft = { id, round: 1, type: 'draft', address: 255, pfn: 0, options: [0, 15, 255], answer: 0, reason: 'Private draft' }
const review = { ...draft, type: 'review', answer: 15, quality: 'pass', reason: 'Private assessment' }
const initial = { id, round: 1, phase: 'draft', draft: null, review: null, previous: null }
const retry = { ...initial, round: 2, previous: { draft, review, issues: ['draft'] } }
const parse = (text, type = 'draft', round = 1) => call('parsePeerPayload', text, id, round, type)
const request = input => call('peerRequest', deepFreeze(input))
const body = text => JSON.parse(text.split('\n').at(-1))

test('draft and independent response are bound to the exact task, phase and round', () => {
  for (const input of [draft, review]) {
    assert.equal(call('validPeerPayload', input, id, 1, input.type), true)
    const text = JSON.stringify(input)
    assert.deepEqual(parse(text, input.type), input)
    assert.equal(parse(text, input.type, 2), null)
    assert.equal(parse(text, input === draft ? 'review' : 'draft'), null)
    for (const delta of [{ id: 'another' }, { round: 2 }, { extra: false }, { answer: '0' },
      { answer: 256 }, { answer: -1 }, { answer: 1.5 }, { reason: '' }, { reason: '  ' },
      { reason: 'line\nbreak' }, { reason: 'line\u2028break' }, { reason: 'password: not-a-secret' },
      { reason: 'x'.repeat(241) }, { reason: null }]) {
      assert.equal(parse(JSON.stringify({ ...input, ...delta }), input.type), null)
    }
  }
  for (const value of ['path/a', 'x'.repeat(65), '', 'sk-fakecredential', 'id\n', 1]) {
    assert.equal(call('validPeerPayload', { ...draft, id: value }, value, 1, 'draft'), false)
  }
})

test('only bounded distinct choices and physical page frames are allowed', () => {
  for (const delta of [{ address: 256 }, { address: -1 }, { address: 2.5 }, { pfn: 16 },
    { pfn: -1 }, { pfn: null }, { answer: 1 }, { options: [0, 1, 256] }, { options: [0, 0, 1] },
    { options: [0, 1] }, { options: [0, 1, 2, 3] }, { options: [0, '1', 2] }, { options: [0, 1, null] }]) {
    assert.equal(parse(JSON.stringify({ ...draft, ...delta })), null)
  }
  assert.equal(parse(JSON.stringify({ ...review, quality: 'approve' }), 'review'), null)
  const missing = { ...review, answer: 42, quality: 'reject' }
  assert.deepEqual(parse(JSON.stringify(missing), 'review'), missing)
})

test('oversized, malformed and duplicate JSON stays outside the workflow', () => {
  const text = JSON.stringify(draft)
  for (const malformed of [null, draft, '', '{}', 'null', '[]', text + '{}', ' '.repeat(2048) + text,
    '{"answer":47,' + text.slice(1), '{"\\u0069d":"other",' + text.slice(1),
    '{"__proto__":{},' + text.slice(1)]) assert.equal(parse(malformed), null)
  const quoted = { ...draft, reason: 'The label "answer": refers to an address.' }
  assert.deepEqual(parse(JSON.stringify(quoted)), quoted)
})

test('the blind review sees only the current numerical problem, never a suggested solution', () => {
  const before = { ...memory.stats }
  const current = { ...draft, round: 2, address: 25, pfn: 13, options: [11, 25, 217], answer: 217 }
  const state = { ...retry, phase: 'review', draft: current, courseId: 'private-course',
    trace: ['Private trace'], path: '/private/path', answer: 'Private solution' }
  const text = request(state)
  assert.match(text, /^\/skill dsh-teacher\nPEER_V1\n/)
  assert.doesNotMatch(text, /private|255/i)
  assert.deepEqual(body(text), { id, round: 2, type: 'review', address: 25, pfn: 13, options: [11, 25, 217] })
  assert.equal(text, request({ ...state, draft: { ...current, answer: 11, reason: 'A different solution' } }))
  assert.deepEqual(memory.stats, before)
})

test('revision passes problem data and closed issue codes without forwarding prior free text', () => {
  assert.deepEqual(body(request(initial)), { id, round: 1, type: 'draft' })
  const text = request(retry)
  assert.deepEqual(body(text), { id, round: 2, type: 'draft', address: 255, pfn: 0, options: [0, 15, 255], issues: ['draft'] })
  assert.doesNotMatch(text, /private/i)
  for (const invalid of [null, {}, { ...initial, id: '../no' }, { ...initial, phase: 'review' },
    { ...initial, round: 3 }, { ...initial, phase: 'decision' }, { ...initial, phase: 'cancelled' },
    { ...retry, previous: null }, { ...retry, previous: { ...retry.previous, issues: ['injected'] } },
    { ...retry, phase: 'review', draft }]) {
    assert.equal(request(invalid), null)
    assert.equal(call('peerExample', invalid), null)
  }
})

test('the local exercise demonstrates a disagreement and a corrected draft without storage', () => {
  const before = { ...memory.stats }
  let state = initial
  for (const round of [1, 2]) {
    const draft = parse(call('peerExample', state), 'draft', round)
    assert.equal(draft.answer, round === 1 ? 96 : 101)
    const review = parse(call('peerExample', { ...state, draft, phase: 'review' }), 'review', round)
    assert.equal(review.answer, 101)
    assert.equal(review.quality, 'pass')
    state = { ...initial, round: 2, previous: { draft, review, issues: ['draft'] } }
  }
  assert.deepEqual(memory.stats, before)
})
