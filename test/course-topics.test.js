import assert from 'node:assert/strict'
import test from 'node:test'
import { NOW, loadClient } from './learning-helpers.mjs'

const course = { id: 'os', deckIds: ['intro', 'vm'] }
const intro = {
  id: 'intro', title: 'Introduction', courseId: 'os',
  questions: [
    { topic: '  Memory ', knowledgeIds: ['vm.page', 'vm.page'] },
    { topic: 'Memory', knowledgeIds: ['vm.tlb', 'vm.page'] },
    { topic: 'memory', knowledgeIds: ['vm.tlb'] },
    { topic: ' Legacy ' },
  ],
  knowledgeGraph: [
    { id: 'vm.page', label: 'Paging' },
    { id: 'vm.map', label: 'Mapping', prerequisites: ['foreign'] },
    { id: 'vm.swap' },
  ],
}
const vm = {
  id: 'vm', title: 'Virtual memory',
  questions: [{ topic: 'Memory', knowledgeIds: ['vm.page'] }],
}

test('chapters group only exact trimmed question topics and preserve repeated IDs across chapters', () => {
  const client = loadClient()
  const decks = [intro, vm]
  const original = structuredClone(decks)
  assert.deepEqual(client.callJson('courseTopicSections', course, decks), [
    { id: 'intro', title: 'Introduction', topics: [
      { label: 'Memory', ids: ['vm.page', 'vm.tlb'] },
      { label: 'memory', ids: ['vm.tlb'] },
      { label: 'Legacy', ids: [] },
      { label: 'Mapping', ids: ['vm.map'] },
      { label: 'vm.swap', ids: ['vm.swap'] },
    ] },
    { id: 'vm', title: 'Virtual memory', topics: [{ label: 'Memory', ids: ['vm.page'] }] },
  ])
  assert.deepEqual(decks, original)
  assert.equal(client.memory.stats.reads + client.memory.stats.writes, 0)
})

test('exclude ambiguous, unassigned and mismatched decks, keeping unlabelled tags and legacy topics distinct', () => {
  const client = loadClient()
  const chapter = { ...vm, questions: [
    { topic: 'Plain', knowledgeIds: ['../bad', 1] }, null, { knowledgeIds: ['plain', 'orphan'] },
  ], knowledgeGraph: [{ id: 'plain', label: 'Plain' }, { id: 'bad id' }, null] }
  const decks = [intro, intro, { ...vm, id: 'unassigned' }, chapter]
  assert.deepEqual(client.callJson('courseTopicSections', course, decks), [
    { id: 'vm', title: 'Virtual memory', topics: [
      { label: 'Plain', ids: [] }, { label: 'Plain', ids: ['plain'] }, { label: 'orphan', ids: ['orphan'] },
    ] },
  ])
  assert.deepEqual(client.callJson('courseTopicSections', course, [{ ...intro, courseId: 'other' }]), [])
  assert.deepEqual(client.callJson('courseTopicSections', null, decks), [])
})

function saved(client, courseId, topicKnowledgeIds) {
  return client.callJson('startTutorial', {
    courseId, sessionId: 'private-' + courseId, goal: 'Private objective', topicKnowledgeIds, materialRefs: [],
  }, NOW)
}

test('a saved session adds only topics owned by this course and does not inspect private fields or events', () => {
  const client = loadClient()
  const sessions = [saved(client, 'other', ['vm.page']), saved(client, 'os', ['vm.tlb', 'foreign', 'vm.map'])]
  const store = client.callJson('tutorialParseStore', JSON.stringify({
    schemaVersion: 1, sessions: sessions.map(item => item.session), events: sessions.map(item => item.event),
  }))
  assert.equal(store.ok, true)
  const decks = [intro, { ...vm, courseId: 'other', knowledgeGraph: [{ id: 'foreign' }] }]
  const chapters = client.callJson('courseTopicSections', course, decks)
  const forbidden = () => assert.fail('private session data accessed')
  for (const key of ['goal', 'checkpoints', 'review', 'answer', 'materialRefs']) {
    Object.defineProperty(store.sessions[1], key, { get: forbidden })
  }
  Object.defineProperty(store, 'events', { get: forbidden })
  assert.deepEqual(client.callJson('courseTopicSections', course, decks, store), [
    ...chapters, { id: null, title: null, topics: [
      { label: 'vm.tlb', ids: ['vm.tlb'] }, { label: 'vm.map', ids: ['vm.map'] },
    ] },
  ])
  assert.deepEqual(client.callJson('courseTopicSections', course, [], store), [])
})

test('unavailable, malformed, duplicate and future sessions leave authored chapters intact', () => {
  const client = loadClient()
  const { session } = saved(client, 'os', ['vm.page'])
  const sections = store => client.callJson('courseTopicSections', course, [intro], store)
  const chapters = sections(null)
  for (const store of [undefined, { ok: false, error: 'corrupt', sessions: [session] },
    { ok: false, error: 'unsupported' }, { ok: true, sessions: {} },
    { ok: true, sessions: [session, session] }, { ok: true, sessions: [{ ...session, schemaVersion: 2 }] },
    { ok: true, sessions: [{ ...session, topicKnowledgeIds: ['vm.page', '../bad'] }] }]) {
    assert.deepEqual(sections(store), chapters)
  }
})
