import assert from 'node:assert/strict'
import test from 'node:test'
import { NOW, deepFreeze, loadClient } from './learning-helpers.mjs'

const { callJson: call, memory } = loadClient()
const start = id => call('peerStart', 'os', id, NOW)
const advance = (state, action, at) => call('peerAdvance', deepFreeze(state), deepFreeze(action), at)
const submit = (state, payload, at) => advance(state, { type: payload.type, payload }, at)

// The oracle is independent of the app, generator and reviewer. 0xAD has
// offset 13. With frame 4 the physical address must be 0x4D = 77.
function pair(id, round, proposed, reviewed, quality = 'pass', options = [77, 64, 13]) {
  return [
    { id, round, type: 'draft', address: 173, pfn: 4, options, answer: proposed, reason: 'Draft rationale' },
    { id, round, type: 'review', address: 173, pfn: 4, options, answer: reviewed, quality, reason: 'Blind check' },
  ]
}

const cases = [
  ['clean', [77, 77], []],
  ['shared', [64, 64], ['draft', 'review']],
  ['missing', [13, 13, 'pass', [64, 13, 173]], ['draft', 'review', 'missing']],
  ['quality', [77, 77, 'reject'], ['quality']],
  ['reviewer', [77, 64], ['review']],
  ['repaired', [64, 77], ['draft'], [77, 77]],
  ['unresolved', [64, 77], ['draft'], [13, 13]],
]

test('single draft vs bounded review compares arithmetic, coverage and cost on matched fixtures', t => {
  const before = { ...memory.stats }
  const metrics = () => ({ requests: 0, characters: 0, simulatedMs: 0, released: 0, wrong: 0 })
  const single = metrics()
  const staged = metrics()
  // One second of synthetic wait per response. No actual model or clock.
  const count = (m, text) => {
    assert.ok(text.length > 0)
    m.requests++
    m.characters += text.length
    m.simulatedMs += 1000
  }
  for (const [id, initial, expected, revision] of cases) {
    let state = start(id)
    let now = NOW
    function runRound(fields) {
      const [draft, review] = pair(id, state.round, ...fields)
      const prompt = call('peerRequest', state)
      assert.equal(typeof prompt, 'string')
      if (state.round === 1) {
        // Counterfactual baseline: expose the generated item without review.
        count(single, prompt)
        single.released++
        if (draft.answer !== 77) single.wrong++
      }
      count(staged, prompt)
      state = submit(state, draft, now += 1000)
      const blind = call('peerRequest', state)
      assert.doesNotMatch(blind, /Draft rationale/)
      assert.equal(typeof blind, 'string')
      count(staged, blind)
      state = submit(state, review, now += 1000)
      assert.equal(state.phase, 'decision')
    }
    runRound(initial)
    assert.deepEqual(state.issues.slice().sort(), expected.slice().sort(), id)
    if (state.issues.length) assert.equal(advance(state, { type: 'accept' }, now), null)
    if (revision) {
      state = advance(state, { type: 'revise' }, now)
      assert.equal(state.round, 2)
      runRound(revision)
      assert.deepEqual(state.previous.draft, pair(id, 1, ...initial)[0])
      assert.equal(advance(state, { type: 'revise' }, now), null)
      if (id === 'unresolved') assert.equal(advance(state, { type: 'accept' }, now), null)
    }
    const release = id === 'clean' || id === 'repaired'
    const terminal = advance(state, { type: release ? 'accept' : 'reject' }, now)
    assert.equal(terminal.phase, release ? 'accepted' : 'rejected')
    if (release) {
      staged.released++
      if (state.draft.answer !== 77) staged.wrong++
    }
    assert.equal(advance(terminal, { type: 'accept' }, now), null)
  }
  const { characters: singleChars, ...baseline } = single
  const { characters: stagedChars, ...bounded } = staged
  assert.deepEqual(baseline, { requests: 7, simulatedMs: 7000, released: 7, wrong: 4 })
  assert.deepEqual(bounded, { requests: 18, simulatedMs: 18000, released: 2, wrong: 0 })
  assert.ok(stagedChars > singleChars && singleChars > 0)
  assert.deepEqual(memory.stats, before)
  t.diagnostic(JSON.stringify({ single, staged }))
})

test('review timeouts, cancellations, stale responses and recovery never publish Quiz evidence', () => {
  const before = { ...memory.stats }
  const id = 'peer-123'
  const [draft, review] = pair(id, 1, 64, 77)
  const pending = submit(start(id), draft, NOW + 1)
  const deadline = pending.expiresAt + 1
  assert.equal(submit(pending, review, deadline), null)
  assert.equal(advance(pending, { type: 'cancel' }, deadline).phase, 'cancelled')
  const cancelled = advance(pending, { type: 'cancel' }, NOW + 2)
  assert.equal(submit(cancelled, review, NOW + 3), null)
  const backup = JSON.stringify(pending)
  assert.equal(call('peerRestore', backup, 'ml', NOW + 2), null)
  const restored = call('peerRestore', backup, 'os', NOW + 2)
  assert.deepEqual(restored, pending)
  assert.equal(submit(restored, { ...review, id: 'wrong-request' }, NOW + 3), null)
  const conflict = submit(restored, review, NOW + 3)
  const revision = advance(conflict, { type: 'revise' }, NOW + 4)
  assert.equal(submit(revision, draft, NOW + 5), null)
  const [fixed, fresh] = pair(id, 2, 77, 77)
  const second = submit(revision, fixed, NOW + 6)
  assert.equal(submit(second, review, NOW + 7), null)
  const final = submit(second, fresh, NOW + 8)
  assert.equal(advance(final, { type: 'accept' }, NOW + 9).phase, 'accepted')
  assert.deepEqual(memory.stats, before)
})

test('the local demonstration models a disagreement, then a separately reviewed revision', () => {
  let state = start('peer-example')
  for (let round = 1; round <= 2; round++) {
    for (const type of ['draft', 'review']) {
      const payload = call('parsePeerPayload', call('peerExample', state), state.id, round, type)
      assert.ok(payload)
      state = submit(state, payload, NOW + 2 * round + (type === 'review' ? 1 : 0))
    }
    if (round === 1) {
      assert.ok(state.issues.includes('draft'))
      state = advance(state, { type: 'revise' }, NOW + 3)
    }
  }
  assert.deepEqual(state.issues, [])
  assert.equal(advance(state, { type: 'accept' }, NOW + 6).phase, 'accepted')
})
