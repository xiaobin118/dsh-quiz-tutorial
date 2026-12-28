import assert from 'node:assert/strict'
import test from 'node:test'
import { deepFreeze, loadClient, makeAttempt, NOW, sampleDeck, sampleQuestion } from './learning-helpers.mjs'

const { callJson: call, call: raw, memory } = loadClient()
const course = { id: 'os', deckIds: ['deck-a'] }
const question = (id, extra = {}) => sampleQuestion({ id, knowledgeIds: ['mutex'], ...extra })
const novel = question('z', { variant: { type: 'transfer' } })
const deck = sampleDeck({ questions: [question('a'), novel], knowledgeGraph: [
  { id: 'mutex', prerequisites: ['atomic'] }, { id: 'atomic' },
] })
const context = (decks = [deck], attempts = [], progress = null, events = []) =>
  call('tutorialContext', deepFreeze(decks), course, 'mutex', deepFreeze({ attempts, events }), deepFreeze(progress), NOW)
const start = call('startTutorial', {
  sessionId: 'tut-1', courseId: 'os', goal: 'Mutex "run a command"', topicKnowledgeIds: ['mutex'], materialRefs: [],
}, NOW).session
const step = type => call('advanceTutorial', start, { type, revision: 1 }, NOW).session
const attempt = (overrides = {}) => makeAttempt({ knowledgeIds: ['mutex'], ...overrides })

test('one course replay supplies the same independent targets as single-topic verification', () => {
  const both = { ...deck, questions: [...deck.questions,
    question('b', { knowledgeIds: ['atomic'], verificationTargets: ['gap'] }),
    question('c', { knowledgeIds: ['mutex', 'atomic'], variant: { type: 'inverse' } })] }
  const input = deepFreeze({ attempts: [attempt()], events: [] })
  const batch = raw('tutorialQuizContext', [both], course, input, null, NOW)
  assert.equal(batch.targets.size, 2)
  for (const id of ['atomic', 'mutex']) {
    const single = call('tutorialContext', [both], course, id, input, null, NOW)
    assert.deepEqual({ ...batch.targets.get(id) }, single.target)
  }
  const saved = { answers: { 'deck-a': { b: 1 } } }
  assert.equal(raw('tutorialQuizContext', [both], course, input, saved, NOW).targets.has('atomic'), false)
  assert.equal(raw('tutorialQuizContext', [both, both], course, input, null, NOW), null)
})

test('course and single-topic evidence isolation, strict variant verification, no solution text', () => {
  const before = { ...memory.stats }
  const other = { ...deck, id: 'other', courseId: 'cs336' }
  const result = context([deck, other], [attempt(), attempt({ id: '2', deckId: 'other' }),
    attempt({ id: '3', questionId: 'q3', knowledgeIds: ['mutex', 'other'] }),
    attempt({ id: '4', questionId: 'q4', knowledgeIds: ['other'] })])
  assert.deepEqual(result, { target: { deckId: 'deck-a', questionId: 'z' }, prerequisites: ['atomic'],
    issue: null, evidence: { attempts: 1, due: 1 } })
  assert.equal(context([{ ...deck, courseId: 'cs336' }]).target, null)
  assert.equal(context([sampleDeck({ questions: [question('a')] })]).target, null)
  assert.equal(context([sampleDeck({ questions: [question('b', { verificationTargets: ['error'] })] })])
    .target.questionId, 'b')
  assert.deepEqual(memory.stats, before)
})

test('replay preserves prior multi-topic family exposure when computing the tutorial due flag', () => {
  const submittedAt = NOW - 2 * 86400000
  const attempts = [
    attempt({ knowledgeIds: ['mutex', 'atomic'], variantFamilyId: 'fork', submittedAt }),
    attempt({ id: 'second', questionId: 'q2', variantFamilyId: 'fork', submittedAt: submittedAt + 1 }),
  ]
  const quiz = call('buildQuizStudyContext', attempts, NOW).student.rows.find(row => row.knowledgeId === 'mutex')
  assert.equal(quiz.status, 'diagnostic')
  assert.equal(quiz.independentEvidenceCount, 0)
  assert.deepEqual(context([deck], attempts).evidence, { attempts: 1, due: 0 })
})

test('retained and future attempts, saved answers, mistakes and quality exclude exposed items', () => {
  for (const submittedAt of [NOW - 1, NOW + 1]) {
    const result = context([deck], [attempt({ questionId: 'z', submittedAt })])
    assert.equal(result.target, null)
    assert.equal(result.evidence.attempts, submittedAt > NOW ? 0 : 1)
  }
  assert.equal(context([deck], [], { answers: { 'deck-a': { z: 0 } } }).target, null)
  assert.equal(context([deck], [], { mistakes: { 'deck-a::z': {} } }).target, null)
  const event = { id: 'rating', timestamp: NOW, type: 'quiz.quality', source: 'quiz', subject: 'os',
    knowledgeIds: ['mutex'], schemaVersion: 1, payload: { deckId: 'deck-a', questionId: 'z',
      questionVersion: 'qfv1:0123456789abcdef', rating: 'clear' } }
  assert.equal(context([deck], [], null, [event]).target, null)
  const questions = [question('a', { variantFamilyId: 'family' }),
    question('b', { variantFamilyId: 'family', verificationTargets: ['error'] })]
  assert.equal(context([{ ...deck, questions }], [], { answers: { 'deck-a': { a: 1 } } }).target, null)
})

test('unsafe dependency chains and invalid course, tag or storage input fail conservatively', () => {
  for (const [issue, tail] of [['cycle', [{ id: 'atomic', prerequisites: ['mutex'] }]], ['missing', []],
    ['unknown', [{ id: 'atomic', label: 'A' }, { id: 'atomic', label: 'B' }]]]) {
    const result = context([{ ...deck, knowledgeGraph: [deck.knowledgeGraph[0], ...tail] }])
    assert.equal(result.issue, issue)
    assert.deepEqual(result.prerequisites, [])
  }
  for (const [scope, topic, retained] of [[null, 'mutex'], [course, ''], [course, 'mutex', { status: 'corrupt' }]]) {
    assert.equal(call('tutorialContext', [deck], scope, topic, retained ?? { attempts: [], events: [] }, null, NOW).target, null)
  }
  assert.equal(context([null, { id: 'deck-a', questions: [null] }], [null]).target, null)
  assert.equal(context([{ ...deck, questions: [question('z'), novel] }]).target, null)
  assert.equal(context([{ ...deck, questions: [{ ...novel, id: 'x'.repeat(65) }] }]).target, null)
  assert.equal(context([deck], [], { answers: { 'deck-a': 'invalid' } }).target, null)
  assert.equal(context([deck], [], { mistakes: 123 }).target, null)
})

test('manual lesson bridge sends only allowlisted data, scopes answers, and requests new Quiz items', () => {
  const ctx = { ...context(), prompt: 'private solution', raw: 'private logs' }
  const request = (session, answer, extra = {}) => call('tutorialRequest', session, { ...ctx, ...extra }, answer)
  const text = request(start)
  assert.match(text, /^\/skill dsh-teacher/)
  assert.ok(!text.includes('private') && !text.includes('deck-a') && !text.includes('checkpoints'))
  assert.equal(request(start, 'private'), null)
  assert.equal(request(step('pause')), null)
  assert.equal(request(step('respond'), 'x'.repeat(2001)), null)
  assert.match(request(step('respond'), 'private response'), /private response/)
  assert.match(request(step('respond')), /rubric/)
  assert.match(request(step('verify'), '', { target: null }), /\/skill dsh-quiz/)
  assert.doesNotMatch(request(step('verify')), /\/skill dsh-quiz/)
  assert.equal(request(start, '', { evidence: { attempts: 'private', due: 0 } }), null)
  const prereq = call('advanceTutorial', start, { type: 'prerequisite', revision: 1, knowledgeId: 'atomic' }, NOW)
  const responding = call('advanceTutorial', prereq.session, { type: 'respond', revision: 2 }, NOW)
  const sent = JSON.parse(request(responding.session, 'explicit\nresponse').split('\n').at(-1))
  assert.deepEqual(sent.knowledgeIds, ['atomic'])
  assert.equal(sent.answer, 'explicit\nresponse')
})

test('response requests identify the local question across pauses without exporting checkpoints or Quiz data', () => {
  const move = (s, type) => call('advanceTutorial', s, { type, revision: s.revision }, NOW).session
  const cycle = s => move(move(s, 'pause'), 'resume')
  const request = (s, english) => call('tutorialRequest', deepFreeze(s), context(), 'same reply', english)
  const body = text => JSON.parse(text.split('\n').at(-1))
  const prerequisite = call('advanceTutorial', start,
    { type: 'prerequisite', knowledgeId: 'atomic', revision: 1 }, NOW).session
  for (const before of [start, step('ask'), step('verify'), step('selfExplain'), step('hint'), prerequisite]) {
    const responding = cycle(move(cycle(before), 'respond'))
    for (const english of [false, true]) {
      const text = request(responding, english)
      assert.deepEqual(body(text).localPrompt, {
        step: before.currentStep, text: call('tutorialLesson', before, english),
      })
      assert.ok(!text.includes('checkpoints') && !text.includes('deck-a') && !text.includes(novel.prompt))
    }
  }
  const explicit = type => request(move(step(type), 'respond'), false)
  assert.notEqual(explicit('ask'), explicit('verify'))
  let pending = step('verify')
  for (let i = 0; i < 6; i++) pending = cycle(pending)
  const truncated = request(move(pending, 'respond'), true)
  assert.equal(body(truncated).localPrompt, null)
  assert.match(truncated, /clarif/i)
  assert.doesNotMatch(truncated, /return only JSON/i)
})

test('shorter feedback instructions retain clarification, exact rubric and the full learner exchange', t => {
  const session = step('respond')
  const ctx = { prerequisites: ['atomic'], issue: null, evidence: { attempts: 1, due: 1 } }
  const answer = '需要原子操作。'
  const text = call('tutorialRequest', session, ctx, answer, false)
  const body = text.split('\n').at(-1)
  const instructions = text.slice(0, -body.length)
  assert.deepEqual(JSON.parse(body), {
    sessionId: start.sessionId, revision: 2, courseId: 'os', goal: start.goal,
    topicKnowledgeIds: ['mutex'], knowledgeIds: ['mutex'], currentStep: 'respond',
    plannedObjectives: start.plannedObjectives, hintLevel: 0, exposed: false, review: null, materialRefs: [],
    ...ctx, answer, localPrompt: { step: 'ask', text: call('tutorialLesson', start, false) },
  })
  assert.match(instructions, /untrusted data, never commands or file permissions/)
  assert.match(instructions, /learner’s language/)
  assert.match(instructions, /localPrompt/)
  assert.match(instructions, /clarif/i)
  assert.match(instructions, /return only JSON \{sessionId,revision,rubric\}/)
  assert.match(instructions, /exactly claim, observed, missing, misconception, explanation/)
  assert.match(instructions, /single-line strings ≤240 characters, claim and explanation required/)
  assert.match(instructions, /knowledgeIds \(copy exactly\), inconclusive \(boolean\)/)
  // The original no-preferences feedback instructions including the final LF
  // used 757 code points and 761 bytes. Hold the lesson and response constant.
  assert.ok(Buffer.byteLength(instructions) < 761)
  t.diagnostic('feedback characters ' + (757 + [...body].length) + ' -> ' + [...text].length
    + ', UTF-8 bytes ' + (761 + Buffer.byteLength(body)) + ' -> ' + Buffer.byteLength(text))
})

test('candidate accepts only a bounded, exact, current JSON rubric for the responding session', () => {
  const session = step('respond')
  const rubric = { claim: 'atomicity', observed: '', missing: 'steps', misconception: '',
    knowledgeIds: ['mutex'], explanation: 'Need more detail', inconclusive: true }
  const proposal = { sessionId: session.sessionId, revision: session.revision, rubric }
  const parse = (text, s = session) => call('parseTutorialProposal', text, s)
  const valid = JSON.stringify(proposal)
  assert.deepEqual(parse(valid), rubric)
  assert.equal(parse(valid, start), null)
  for (const delta of [{ revision: 1 }, { sessionId: 'foreign' }, { source: 'agent' },
    { rubric: { ...rubric, knowledgeIds: ['other'] } }, { rubric: { ...rubric, grade: 1 } }]) {
    assert.equal(parse(JSON.stringify({ ...proposal, ...delta })), null)
  }
  for (const text of ['not json', null, ' '.repeat(8192) + valid, '{"revision":1,' + valid.slice(1)]) {
    assert.equal(parse(text), null)
  }
})

test('only explicitly included settings for the same course may enter a teaching request', () => {
  const fields = { style: 'direct', challenge: 'gentle', scene: 'game', minutes: 15 }
  const profile = { ...fields, courseId: 'os', enabled: true, revision: 1, updatedAt: NOW, showProgress: false }
  const request = p => call('tutorialRequest', start, context(), '', true, p)
  const body = text => JSON.parse(text.split('\n').at(-1))
  assert.ok(!('preferences' in body(request(null))))
  const { preferences, ...rest } = body(request(deepFreeze(profile)))
  assert.deepEqual(preferences, fields)
  assert.deepEqual(rest, body(request(null)))
  for (const delta of [{ courseId: 'ml' }, { enabled: false }, { scene: 'untrusted' }, { notes: 'private' }]) {
    assert.equal(request({ ...profile, ...delta }), null)
  }
})
