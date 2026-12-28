import assert from 'node:assert/strict'
import test from 'node:test'
import { NOW, deepFreeze, loadClient } from './learning-helpers.mjs'

const { call, callJson, memory } = loadClient()
const course = 'os'
const id = 'peer-123'
const start = () => callJson('peerStart', course, id, NOW)
const advance = (state, type, payload, now = NOW) =>
  callJson('peerAdvance', deepFreeze(state), deepFreeze(payload ? { type, payload } : { type }), now)
const restore = (state, now = NOW) => callJson('peerRestore', JSON.stringify(state), course, now)
const draft = (overrides = {}) => ({
  id, round: 1, type: 'draft', address: 30, pfn: 0, options: [30, 14, 0], answer: 14,
  reason: 'Offset 14 in frame zero.', ...overrides,
})
const review = (overrides = {}) => ({
  id, round: 1, type: 'review', address: 30, pfn: 0, options: [30, 14, 0], answer: 14, quality: 'pass', reason: '16 * 0 + 14 = 14.', ...overrides,
})
const decide = (question = draft(), assessment = review()) =>
  advance(advance(start(), 'draft', question), 'review', { ...assessment, options: question.options })

test('only a reviewed and explicitly accepted translation reaches practice, with no storage writes', () => {
  const before = { ...memory.stats }
  const a = start()
  assert.equal(a.phase, 'draft')
  assert.equal(a.expiresAt, NOW + 3600000)
  assert.equal(advance(a, 'accept'), null)
  assert.equal(advance(a, 'review', review()), null)
  const b = advance(a, 'draft', draft())
  assert.equal(b.phase, 'review')
  assert.equal(advance(b, 'accept'), null)
  assert.equal(advance(b, 'draft', draft()), null)
  const c = advance(b, 'review', review())
  assert.equal(c.phase, 'decision')
  assert.deepEqual(c.issues, [])
  assert.equal(c.previous, null)
  assert.equal(call('peerExpected', c.draft), 14)
  assert.equal(call('peerExpected', draft({ pfn: 15, address: 255 })), 255)
  assert.equal(call('peerExpected', draft({ pfn: 0, address: 0 })), 0)
  const d = advance(c, 'accept')
  assert.equal(d.phase, 'accepted')
  assert.equal(advance(c, 'reject').phase, 'rejected')
  assert.equal(advance(c, 'revise').round, 2)
  assert.deepEqual(d.trace.map(row => row.type), ['start', 'draft', 'review', 'accept'])
  for (const state of [a, b, c, d]) assert.deepEqual(restore(state), state)
  assert.deepEqual(memory.stats, before)
})

test('agreement on a wrong answer is never approval and the arithmetic check is independent of quality', () => {
  for (const [question, assessment, issues] of [
    [draft({ answer: 30 }), review(), ['draft']],
    [draft(), review({ answer: 30 }), ['review']],
    [draft(), review({ quality: 'reject' }), ['quality']],
    [draft({ answer: 0 }), review({ answer: 0 }), ['draft', 'review']],
    [draft({ options: [0, 1, 2], answer: 2 }), review({ answer: 2, quality: 'reject' }),
      ['draft', 'review', 'quality', 'missing']],
    [draft({ options: [0, 1, 2], answer: 2 }), review(), ['draft', 'missing']],
  ]) {
    const state = decide(question, assessment)
    assert.deepEqual(state.issues, issues)
    assert.equal(advance(state, 'accept'), null)
    assert.equal(advance(state, 'reject').phase, 'rejected')
  }
})

test('one revision preserves disagreements and requires an independently bound second review', () => {
  const first = decide(draft({ answer: 0 }))
  const next = advance(first, 'revise')
  assert.deepEqual(next.previous, { draft: first.draft, review: first.review, issues: ['draft'] })
  assert.equal(next.phase, 'draft')
  assert.equal(next.draft, null)
  assert.equal(next.review, null)
  assert.equal(next.expiresAt, first.expiresAt)
  assert.equal(advance(next, 'draft', draft()), null)
  const corrected = advance(next, 'draft', draft({ round: 2 }))
  assert.equal(advance(corrected, 'review', review()), null)
  const decision = advance(corrected, 'review', review({ round: 2 }))
  assert.equal(advance(decision, 'revise'), null)
  const result = advance(decision, 'accept')
  assert.equal(result.trace.length, 7)
  assert.deepEqual(restore(result), result)
  const stillWrong = advance(corrected, 'review', review({ round: 2, quality: 'reject' }))
  assert.equal(advance(stillWrong, 'revise'), null)
  assert.equal(advance(stillWrong, 'accept'), null)
  assert.equal(advance(stillWrong, 'reject').phase, 'rejected')
})

test('deadlines and terminal phases are enforced and timeout still allows local cancellation', () => {
  const a = start()
  const b = advance(a, 'draft', draft(), NOW + 100)
  const c = advance(b, 'review', review(), NOW + 101)
  assert.equal(advance(c, 'accept', null, NOW + 100), null)
  assert.equal(restore(c, NOW + 100), null)
  assert.equal(restore(c, c.expiresAt), null)
  assert.equal(advance(c, 'accept', null, c.expiresAt), null)
  assert.equal(advance(c, 'accept', null, c.expiresAt - 1).phase, 'accepted')
  for (const state of [a, b, c]) {
    const cancelled = advance(state, 'cancel', null, c.expiresAt + 1)
    assert.equal(cancelled.phase, 'cancelled')
    assert.equal(advance(cancelled, 'cancel', null, c.expiresAt + 2), null)
  }
  for (const end of ['cancel', 'accept', 'reject']) {
    const state = advance(c, end, null, NOW + 102)
    for (const next of ['accept', 'reject', 'cancel', 'revise']) {
      assert.equal(advance(state, next, null, NOW + 103), null)
    }
  }
})

test('invalid requests and altered or cross-course checkpoints fail closed without a partial replay', () => {
  for (const bad of [null, '../', 'abc/def', 'a'.repeat(65), '', 'a b', 'sk-fakecredential']) {
    assert.equal(call('peerStart', course, bad, NOW), null)
  }
  assert.equal(call('peerStart', '../os', id, NOW), null)
  assert.equal(call('peerStart', course, id, 8640000000000000), null)
  assert.equal(call('peerAdvance', null, null, NOW), null)
  assert.equal(call('peerAdvance', start(), { type: 'cancel', extra: true }, NOW), null)
  for (const payload of [draft({ id: 'other' }), draft({ answer: 1 }), draft({ round: 2 }), review()]) {
    assert.equal(advance(start(), 'draft', payload), null)
  }
  const s = decide(draft({ answer: 0 }))
  const raw = JSON.stringify(s)
  assert.equal(call('peerRestore', raw, 'other', NOW), null)
  for (const bad of [null, '{', '[]', raw.replace('{', '{"id":"other",'), ' '.repeat(32769) + raw]) {
    assert.equal(call('peerRestore', bad, course, NOW), null)
  }
  for (const delta of [
    { schemaVersion: 2 }, { phase: 'accepted' }, { issues: [] }, { extra: true },
    { expiresAt: NOW + 9999999 }, { trace: [] }, { trace: s.trace.slice(1) },
    { trace: [...s.trace, ...s.trace] }, { trace: [{ type: 'start', at: NOW - 1 }, ...s.trace.slice(1)] },
    { trace: [...s.trace, { type: 'accept', at: NOW }] }, { review: review({ answer: 30 }) },
  ]) {
    assert.equal(restore({ ...s, ...delta }), null)
    assert.equal(advance({ ...s, ...delta }, 'accept'), null)
  }
})

test('accepted proposals own snapshots of the caller input', () => {
  const payload = draft()
  const next = call('peerAdvance', start(), { type: 'draft', payload }, NOW)
  payload.options[0] = 55
  payload.reason = 'Changed'
  assert.equal(next.draft.options[0], 30)
  assert.equal(next.trace[1].payload.reason, draft().reason)
})

test('restored branches with the same numeric answer cannot exchange reviews', () => {
  const origin = start()
  const verdict = review()
  for (const delta of [{ address: 46 }, { pfn: 1 }, { options: [0, 14, 30] }]) {
    const changed = advance(restore(origin), 'draft', draft(delta))
    assert.equal(advance(changed, 'review', verdict), null)
  }
})
