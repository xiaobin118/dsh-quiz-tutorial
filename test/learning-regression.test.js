/**
 * v1.3.0 learning-history release guards.
 *
 * These are deliberately package-level checks: the release version, the
 * generated bundle staying in sync with `client/src`, no new host surface or
 * network dependency sneaking in, the new locale keys staying in parity, and
 * the docs actually explaining the feature and its local-only privacy model.
 * Behavioural history/analytics coverage lives in
 * `test/learning-integration.test.js`.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { apply } from '../index.js'
import { ROOT, loadClient, memoryStorage } from './learning-helpers.mjs'
import { stubContext, tempDirs } from './helpers.mjs'

const read = (relative) => readFileSync(join(ROOT, relative), 'utf8')

test('package version is 3.5.0 and client.js is in sync with client/src', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.version, '3.5.0')

  const check = spawnSync(process.execPath, ['tools/build_client.mjs', '--check'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  assert.equal(check.status, 0, `client.js is stale:\n${check.stdout}\n${check.stderr}`)

  // Every source module must be listed in the build script (no orphan module
  // silently left out of the shipped bundle).
  const buildScript = read('tools/build_client.mjs') + read('modules/registry.js')
  const modules = readdirSync(join(ROOT, 'client', 'src')).filter((name) => name.endsWith('.js'))
  for (const name of modules) {
    assert.ok(buildScript.includes(`'${name}'`), `tools/build_client.mjs must list client/src/${name}`)
  }
  for (const name of ['history.js', 'analytics.js', 'learning-ui.js']) {
    assert.ok(modules.includes(name), `client/src/${name} should exist`)
  }

  const bundle = read('client.js')
  for (const marker of [
    'HISTORY_KEY',
    'HISTORY_BACKUP_KEY',
    'questionVersion',
    'canonicalQuestionForVersion',
    'buildLearningAttempt',
    'appendAttempt',
    'purgeDeckHistory',
    'summarizeAttempts',
    'summarizeConfidence',
    'buildLearningSummary',
    'ConfidencePicker',
    'LearningDashboard',
    'LearningAside',
    'StatsIcon',
  ]) {
    assert.ok(bundle.includes(marker), `client.js must ship ${marker}`)
  }
  assert.match(bundle, /dsh-quiz:history:v1/, 'the shipped bundle carries the history key literal')
})

test('no new runtime dependencies were added', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal('dependencies' in pkg, false, 'v3.5.0 stays dependency-free at runtime')
  assert.deepEqual(Object.keys(pkg.devDependencies ?? {}), ['mermaid'], 'only the vendored mermaid build needs a dev dependency')
})

test('Teacher preserves Quiz endpoints and tools and exposes no learning history routes', () => {
  const dirs = tempDirs()
  try {
    const stub = stubContext()
    apply(stub.ctx, { userDir: dirs.userDir })
    const routePaths = stub.routes.map((route) => route.path)
    assert.deepEqual(routePaths, [
      '/dsh-quiz/decks',
      '/dsh-quiz/decks/delete',
      '/dsh-quiz/mermaid.min.js',
      '/dsh-teacher/notes/citation',
      '/dsh-teacher/courses',
      '/dsh-teacher/courses/create',
    ])
    assert.deepEqual(stub.tools.map((tool) => tool.name), ['quiz_list_decks', 'quiz_save_deck', 'quiz_delete_deck'])
    assert.deepEqual(stub.skills.map((skill) => skill.name), ['dsh-quiz', 'dsh-teacher'])
    assert.equal(routePaths.some((path) => /history|analytics|learning/i.test(path)), false)
  } finally {
    dirs.cleanup()
  }

  const host = read('index.js')
  for (const forbidden of ['/dsh-quiz/history', '/dsh-quiz/analytics', '/dsh-quiz/learning', '/dsh-quiz/metrics']) {
    assert.equal(host.includes(forbidden), false, `the Host must not register ${forbidden}`)
  }
})

test('learning history stays local: no network calls or telemetry in the new client modules', () => {
  const page = read('client/src/page.js')
  assert.equal(/\/dsh-quiz\/(history|analytics|learning)/.test(page), false)
  for (const file of ['client/src/history.js', 'client/src/analytics.js', 'client/src/learning-ui.js']) {
    const source = read(file)
    for (const pattern of [/\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /EventSource/, /https?:\/\//]) {
      assert.equal(pattern.test(source), false, `${file} must not perform network I/O (${pattern})`)
    }
  }
  // The page still talks only to the existing deck routes.
  const endpoints = [...page.matchAll(/fetch\(([^,)]+)/g)].map((match) => match[1].trim())
  for (const endpoint of endpoints) {
    assert.match(endpoint, /^(ENDPOINT|DELETE_ENDPOINT)$/, `unexpected fetch target in page.js: ${endpoint}`)
  }
})

test('zh/en locale key sets are identical and include the v1.2 learning keys', () => {
  const client = loadClient({ memory: memoryStorage() })
  const zhKeys = client.runJson('Object.keys(zh).sort()')
  const enKeys = client.runJson('Object.keys(en).sort()')
  assert.deepEqual(zhKeys, enKeys, 'zh and en must define the same keys')

  const keys = new Set(zhKeys)
  for (const key of [
    'app.analytics',
    'analytics.title',
    'analytics.sub',
    'analytics.kicker',
    'analytics.railMeta',
    'analytics.period.7d',
    'analytics.period.30d',
    'analytics.period.all',
    'analytics.clearConfirm',
    'confidence.label',
    'confidence.1',
    'confidence.2',
    'confidence.3',
    'confidence.4',
    'confidence.hint',
    'confidence.locked',
    'confidence.none',
  ]) {
    assert.ok(keys.has(key), `missing locale key ${key}`)
  }
  for (const prefix of ['analytics.copy', 'analytics.misconceptions.', 'analytics.history.']) {
    const matches = zhKeys.filter((key) => key.startsWith(prefix))
    assert.ok(matches.length > 0, `no locale keys start with ${prefix}`)
    for (const key of matches) {
      assert.equal(typeof client.run(`zh[${JSON.stringify(key)}]`), 'string', `${key} has no zh text`)
      assert.equal(typeof client.run(`en[${JSON.stringify(key)}]`), 'string', `${key} has no en text`)
    }
  }
})

test('the zh keyboard hint is unchanged', () => {
  const client = loadClient({ memory: memoryStorage() })
  assert.equal(client.run("zh['quiz.keyboardHint']"), '键盘：A–F 选答案，← / → 切题')
  assert.match(client.run("en['quiz.keyboardHint']"), /A–F/)
})

test('docs/learning-model.md exists and explains the learning model honestly', () => {
  assert.equal(existsSync(join(ROOT, 'docs', 'learning-model.md')), true, 'docs/learning-model.md is missing')
  const doc = read('docs/learning-model.md')
  assert.ok(doc.length > 400, 'docs/learning-model.md is too thin to be the model reference')
  const concepts = [
    [/first attempt|首次作答|第一次/i, 'first-attempt semantics'],
    [/retry|重做|重试/i, 'retry attempts'],
    [/review|重练|错题重练/i, 'review attempts'],
    [/confidence|置信|确定程度/i, 'confidence levels'],
    [/misconception|diagnosis|误区|易错|诊断/i, 'misconception/diagnosis model'],
    [/version|版本/i, 'question versioning'],
    [/2000/, 'attempt cap'],
    [/512/, 'byte cap'],
    [/local|本机|本地|浏览器|不上传|隐私|privacy/i, 'local-only storage'],
    [/append|追加|只增|不可变|immutable/i, 'append-only / immutable attempts'],
  ]
  for (const [pattern, label] of concepts) {
    assert.match(doc, pattern, `docs/learning-model.md should cover ${label}`)
  }
  // Legacy answers/mistakes must never be backfilled into attempts.
  assert.match(doc, /旧|之前|legacy|v1\.1|v1\.2/i)
  assert.match(doc, /不会|不补|not|never/i)
})

test('skill.md and deck-format document diagnosis and the learning summary', () => {
  const skill = read('skill.md')
  const format = read('docs/deck-format.md')
  for (const doc of [skill, format]) {
    assert.match(doc, /diagnosis/, 'docs must name option.diagnosis')
    assert.match(doc, /knowledgeId/)
    assert.match(doc, /category/)
  }
  assert.match(skill, /学习摘要|学习总结|学习记录|learning summary/i, 'skill.md should mention the learning summary')
  for (const category of ['definition', 'condition', 'concept', 'strategy', 'calculation', 'counterexample', 'transfer']) {
    assert.ok(format.includes(category), `docs/deck-format.md should document diagnosis category ${category}`)
  }
})

test('READMEs describe learning history, confidence, analytics and local-only privacy', () => {
  const zh = read('README.md')
  const en = read('README.en.md')
  assert.match(zh, /学习记录|学习历史|学习统计/)
  assert.match(zh, /确定程度|置信度|信心/)
  assert.match(zh, /总览|统计|仪表盘|分析/)
  assert.match(zh, /学习总结|复制/)
  assert.match(zh, /本机|本地|不上传|不联网|隐私/)
  assert.match(zh, /误区|易错|诊断/)

  assert.match(en, /learning history|study history/i)
  assert.match(en, /confidence/i)
  assert.match(en, /dashboard|summary|analytics/i)
  assert.match(en, /local|privacy|on-device|does not upload|never leaves/i)
  assert.match(en, /misconception|diagnosis/i)
})

test('the Host save-tool schema hint teaches diagnosis and the new decks stay compatible', () => {
  const stub = stubContext()
  const dirs = tempDirs()
  try {
    apply(stub.ctx, { userDir: dirs.userDir })
    const saveTool = stub.tools.find((tool) => tool.name === 'quiz_save_deck')
    assert.ok(saveTool, 'quiz_save_deck is registered')
    assert.match(saveTool.description, /diagnosis/, 'DECK_SCHEMA_HINT must document diagnosis')
    assert.match(saveTool.description, /knowledgeId/)
    assert.match(saveTool.description, /category/)
    assert.match(saveTool.description, /counterexample/)
  } finally {
    dirs.cleanup()
  }
})

test('the new CSS classes ship and use theme tokens instead of hardcoded colors', () => {
  const styles = read('client/src/styles.js')
  for (const selector of ['.dshq-confidence', '.dshq-learning']) {
    assert.ok(styles.includes(selector), `client/src/styles.js should style ${selector}`)
  }
  const learningCss = styles.slice(styles.indexOf('.dshq-confidence'))
  assert.ok(learningCss.length > 200, 'the learning styles should be a real block')
  assert.equal(/#[0-9a-f]{3,8}\b/i.test(learningCss), false, 'learning styles must use theme tokens, not hex colors')
})
