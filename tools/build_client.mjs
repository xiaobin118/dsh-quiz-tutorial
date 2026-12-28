#!/usr/bin/env node
/**
 * Build the one classic-script bundle DSH serves for this package.
 *
 * DSH's client module system serves exactly one bundle per package
 * (`exports["./client"]`) and resolves `require` against the platform module
 * table; it cannot resolve package-local ESM imports.  The client half
 * therefore lives in `client/src/*.js` as plain top-level modules, and this
 * dependency-free script concatenates them — in the explicit order below —
 * into `client.js`, which remains the served, versioned artifact.
 *
 * Usage:
 *   node tools/build_client.mjs           # write client.js
 *   node tools/build_client.mjs --check   # fail when client.js is stale
 */

import { registry, validateRegistry } from '../modules/registry.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const SRC = join(ROOT, 'client', 'src')
const OUT = join(ROOT, 'client.js')

/**
 * Order matters only for top-level `const` initialization: `base.js` first
 * (addresses), `locale.js`/`styles.js`/`text.js`/`math.js` are independent, and
 * `state.js` reads `STORAGE_KEY`.  Factory modules may declare functions in any
 * order because function declarations hoist inside the factory scope.
 */
const SHARED = [
  'base.js', 'relation-locale.js', 'global-locale.js', 'graph-review-locale.js', 'graph-edit-locale.js', 'relation-style.js', 'journey-locale.js', 'journey-style.js', 'peer-locale.js', 'peer-style.js', 'autonomy-locale.js', 'autonomy-style.js', 'scene-locale.js', 'scene-style.js',
  'guided-locale.js', 'guided-style.js', 'tlb-locale.js', 'tlb-style.js',
  'coding-locale.js', 'coding-style.js', 'teacher-notes-locale.js', 'teacher-styles.js', 'teacher-notes-style.js', 'policy-locale.js', 'policy-style.js', 'curriculum-locale.js', 'curriculum-style.js', 'memory-locale.js', 'memory-style.js', 'tutorial-locale.js', 'tutorial-style.js', 'locale.js', 'styles.js', 'text.js', 'math.js', 'state.js',
  'learning-core.js', 'history.js', 'analytics.js', 'diagnosis.js',
  'quiz-evidence.js', 'student-model.js', 'review-scheduler.js', 'review-request.js', 'adaptive-selection.js', 'item-quality.js', 'knowledge-graph.js', 'relation-index.js', 'global-index.js', 'global-views.js', 'roadmap-catalog.js', 'course-topics.js', 'knowledge-path.js', 'graph-study.js', 'teacher.js',
  'tutorial-engine.js', 'tutorial-store.js', 'tutorial-bridge.js', 'tutorial-lessons.js',
  'autonomy-store.js', 'memory-profile.js', 'learning-check.js', 'memory-evidence.js', 'memory-actions.js',
  'lab-catalogue.js', 'tlb-engine.js', 'peer-bridge.js', 'peer-engine.js',
  'curriculum-state.js', 'curriculum-store.js', 'curriculum-selector.js',
  'policy-decision.js', 'policy-log.js',
]
const modules = validateRegistry(registry)
const FACTORY = ['mermaid.js', 'components.js', ...modules.flatMap(entry => entry.files),
  'journey-page.js', 'teacher-page.js', 'panel.js']

const BANNER = `/**
 * dsh-quiz — Client half.  GENERATED FILE — do not edit.
 *
 * Source lives in client/src/*.js (one module per concern):
 *   base.js        routes/keys derived from this script's URL
 *   locale.js      zh/en dictionaries (namespace dsh-quiz)
 *   styles.js      theme-token CSS + injector
 *   text.js        display helpers
 *   math.js        math-lite tokenizer for authored deck prose
 *   state.js       pure answers/mistakes/hidden helpers
 *   learning-core.js general learning events, store codec, general analytics
 *   history.js     quiz event adapter + versioned local history storage
 *   analytics.js   quiz analytics, dashboard selectors + Markdown summary
 *   diagnosis.js   misconception evidence, review states, generation request
 *   quiz-evidence.js quiz attempts to knowledge observations
 *   student-model.js weighted Bayesian observation updates and replay
 *   review-scheduler.js elapsed-time review windows
 *   review-request.js local review request formatter
 *   adaptive-selection.js local next-question ranking
 *   item-quality.js per-version evidence and feedback
 *   knowledge-graph.js prerequisite analysis and practice suggestions
 *   mermaid.js     lazy local Mermaid runtime + diagram component
 *   components.js  icons, matrix, options, solution cards, notes
 *   notebook.js    mistake log
 *   learning-ui.js confidence picker, learning dashboard, stats icon
 *   page.js        the stateful QuizPage
 *   teacher*.js    course workspace, teaching policy, citations and lab
 *   panel.js       plugin face (locale/styles/panels)
 *
 * \`components\`/\`notebook\`/\`page\`/\`panel\` are factory bodies, written with
 * the 4-space factory indent because this script inlines them verbatim.  Edit a
 * source file, then run \`npm run build:client\`; \`npm run check\` fails when
 * client.js is stale.  DSH serves this single bundle, so keep it in sync.
 */
`

function readModule(name) {
  const text = readFileSync(join(SRC, name), 'utf8').replace(/\s+$/u, '')
  if (text.trim() === '') throw new Error(`client/src/${name} is empty`)
  return text
}

function build() {
  const shared = SHARED.map(readModule).join('\n\n')
  const descriptors = modules.map(({ id, labelKey, requiresCourse }) => ({ id, labelKey, requiresCourse }))
  const panels = modules.map(entry => JSON.stringify(entry.id) + ': ' + entry.panel).join(', ')
  const factory = FACTORY.map(readModule).join('\n\n')
  return `${BANNER}
${shared}
const TEACHER_MODULES = ${JSON.stringify(descriptors)}
window.__ModuleLoader__.load({
  id: 'dsh-quiz-tutorial',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

${factory}

    const panels = { ${panels} }
    function teacherPanel(id) { return Object.hasOwn(panels, id) ? panels[id] : null }

    return pluginFace()
  },
})
`
}

const output = build()
if (process.argv.includes('--check')) {
  let current = ''
  try {
    current = readFileSync(OUT, 'utf8')
  } catch {
    console.error('client.js: missing; run npm run build:client')
    process.exit(1)
  }
  if (current !== output) {
    console.error('client.js: stale; run npm run build:client')
    process.exit(1)
  }
  console.log('client.js: up to date')
} else {
  writeFileSync(OUT, output, 'utf8')
  console.log(`wrote client.js (${Buffer.byteLength(output)} bytes from ${SHARED.length + FACTORY.length} modules)`)
}
