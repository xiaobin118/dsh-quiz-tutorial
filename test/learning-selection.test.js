import assert from 'node:assert/strict'
import test from 'node:test'
import { deepFreeze, loadClient, makeAttempt, NOW, sampleDeck, sampleQuestion } from './learning-helpers.mjs'

const { callJson: call } = loadClient()
const course = { id: 'os', deckIds: ['deck-a'] }
const question = (id, type, extra = {}) =>
  sampleQuestion({ id, knowledgeIds: ['mutex'], variant: { type }, ...extra })
const structural = question('a', 'structural')
const transfer = question('z', 'transfer')
const attempt = (id, extra = {}) =>
  makeAttempt({ id, questionId: id, knowledgeIds: ['mutex'], submittedAt: NOW - 5, ...extra })
const first = attempt('first')
const applied = attempt('second', { submittedAt: NOW - 1, eventSchemaVersion: 2,
  variant: { type: 'transfer' }, misconceptionSnapshots: [] })
const wrong = { selected: [1], isCorrect: false }

function next(attempts, questions = [structural, transfer], progress = null) {
  const history = call('parseHistory', call('serializeHistory', attempts))
  assert.equal(history.attempts.length, attempts.length)
  return call('tutorialContext', deepFreeze([sampleDeck({ questions })]), course,
    'mutex', deepFreeze(history), deepFreeze(progress), NOW).target?.questionId
}

test('Teacher favors an unseen transfer task after independent success and leaves Quiz defaults intact', () => {
  for (const questions of [[structural, transfer], [transfer, structural]]) {
    assert.equal(next([], questions), 'a')
    assert.equal(next([first], questions), 'z')
    const student = call('buildStudentReviewView', [first], NOW)
    const input = { decks: [sampleDeck({ questions })], student, attempts: [first] }
    assert.equal(call('selectAdaptiveQuestions', input)[0].questionId, 'a')
    assert.equal(next([first, applied], questions), 'a')
    assert.equal(next([first, { ...applied, explanationViewedBefore: true }], questions), 'z')
    assert.equal(next([{ ...first, mode: 'transfer' }], questions), 'z')
  }
})

test('only independent successes for the current course and skill affect the transfer preference', () => {
  for (const changes of [
    { mode: 'retry' }, { attemptNumber: 2 }, { explanationViewedBefore: true },
    { knowledgeIds: ['mutex', 'other'] }, { knowledgeIds: ['other'] },
    { deckId: 'outside' }, { submittedAt: NOW + 1 }, wrong,
  ]) assert.equal(next([{ ...first, ...changes }]), 'a')
  assert.equal(next([first, { ...applied, deckId: 'outside' }]), 'z')
  assert.equal(next([first, { ...applied, ...wrong }]), 'a')
  assert.equal(next([first, { ...applied, ...wrong, mode: 'retry' }]), 'z')
})

test('targeted misconception checks outrank transfer and all exposure gates remain active', () => {
  const targeted = question('zz', 'inverse', { verificationTargets: ['race'] })
  const error = attempt('miss', { ...wrong, misconceptionIds: ['race'], submittedAt: NOW - 10 })
  assert.equal(next([error, first], [structural, transfer, targeted]), 'zz')
  assert.equal(next([first], [structural, transfer], { answers: { 'deck-a': { z: 0 } } }), 'a')
  assert.equal(next([first], [structural, transfer], { mistakes: { 'deck-a::z': {} } }), 'a')
  assert.equal(next([first, { ...applied, submittedAt: NOW + 1, questionId: 'z' }]), 'a')
  assert.equal(next([first], [structural, transfer, transfer]), undefined)
  assert.equal(next([first], [structural, { ...transfer, knowledgeIds: ['mutex', 'other'] }]), 'a')
  assert.equal(next([first], [transfer, question('y', 'transfer')]), 'y')
})

test('new independent errors reopen the transfer check after successful correction', () => {
  const transferred = { ...applied, submittedAt: NOW - 10 }
  const error = attempt('error', { ...wrong, submittedAt: NOW - 8 })
  assert.equal(next([transferred, error]), 'a')
  assert.equal(next([transferred, error, first]), 'z')
})
