// Synthetic, local benchmark. --fixtures emits the exact strings for any
// offline tokenizer. No model calls, user data or installed DSH are needed.
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { apply, __internal } from '../index.js'
import { stubContext, tempDirs } from '../test/helpers.mjs'
import { loadClient, NOW, sampleDeck } from '../test/learning-helpers.mjs'

const dirs = tempDirs()
try {
  const { ctx, tools } = stubContext()
  apply(ctx, { userDir: dirs.userDir })
  const list = tools.find(tool => tool.name === 'quiz_list_decks')
  mkdirSync(dirs.userDir, { recursive: true })
  for (let i = 0; i < 100; i++) {
    const deck = sampleDeck({ id: 'os-' + i, title: '虚拟内存与页面置换 ' + i, subject: '操作系统' })
    writeFileSync(join(dirs.userDir, deck.id + '.json'), JSON.stringify(deck))
  }
  const lookup = list.parameters.properties.id ? { id: 'os-100' } : {}
  const result = await list.execute(lookup)
  if (!result.ok) throw Error('Deck lookup failed')
  const { call } = loadClient()
  const rows = ['page', 'mutex', 'semaphore', 'mapping', 'tlb'].map((skill, i) => ({
    subject: '操作系统', knowledgeId: 'os.' + skill, misconceptionReferences: [skill + '.gap', skill + '.error'],
    status: ['overdue', 'due', 'diagnostic', 'upcoming', 'due'][i], reviewReason: 'scheduled',
    independentEvidenceCount: 4, successfulEvidenceCount: 3, failedEvidenceCount: 1,
  }))
  const first = call('startTutorial', { sessionId: 'tut-1', courseId: 'os', goal: 'Mutex',
    topicKnowledgeIds: ['mutex'], materialRefs: [] }, NOW).session
  const session = call('advanceTutorial', first, { type: 'respond', revision: 1 }, NOW).session
  const context = { prerequisites: ['atomic'], issue: null, evidence: { attempts: 1, due: 1 } }
  const samples = {
    tools: JSON.stringify(tools.map(({ name, description, parameters }) => ({ name, description, parameters }))),
    skill: __internal.skillBody(),
    lookup: list.output.render(lookup, result)[0].text,
    reviewZh: call('buildReviewGenerationRequest', rows, { language: 'zh' }),
    reviewEn: call('buildReviewGenerationRequest', rows, { language: 'en' }),
    feedback: call('tutorialRequest', session, context, '需要原子操作。', false),
  }
  for (const value of Object.values(samples)) {
    if (!value || typeof value !== 'string') throw Error('Missing fixture')
  }
  const metrics = Object.fromEntries(Object.entries(samples).map(([key, text]) =>
    [key, { characters: [...text].length, utf8Bytes: Buffer.byteLength(text) }]))
  console.log(JSON.stringify(process.argv.includes('--fixtures') ? samples : metrics))
} finally {
  dirs.cleanup()
}
