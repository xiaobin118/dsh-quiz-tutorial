// Shared by the Host and the static bundle builder. No dynamic client imports.
import { activateTutorial } from './tutorial/host.js'
import { activateQuiz } from './quiz/host.js'

function activateNotes({ registerRoute, meta, citation }) {
  registerRoute(meta.routePrefix + '/citation', 'POST', citation)
}

export const registry = [
  {
    activate: activateQuiz,
    id: 'quiz', labelKey: 'teacher.quiz', panel: 'QuizPage', requiresCourse: false,
    routePrefix: '/dsh-quiz', tools: ['quiz_list_decks', 'quiz_save_deck', 'quiz_delete_deck'],
    skills: ['dsh-quiz'], storage: { namespace: 'dsh-quiz', dir: 'dsh-quiz/decks' },
    files: ['notebook.js', 'learning-ui.js', 'page.js'],
  },
  {
    activate: activateNotes,
    id: 'notes', labelKey: 'teacher.notes', panel: 'NotesPage', requiresCourse: true,
    routePrefix: '/dsh-teacher/notes', tools: [], skills: [], files: ['teacher-notes.js'],
  },
  {
    id: 'lab', labelKey: 'teacher.lab', panel: 'LabPage', requiresCourse: false,
    routePrefix: null, tools: [], skills: [], files: ['teacher-lab.js', 'tlb-page.js', 'coding-page.js', 'peer-page.js', 'lab-page.js'],
  },
  {
    activate: activateTutorial,
    id: 'tutorial', labelKey: 'teacher.tutorial', panel: 'TutorialPage', requiresCourse: true,
    routePrefix: null, tools: [], skills: ['dsh-teacher'], files: ['tutorial-page.js'],
  },
  {
    id: 'memory', labelKey: 'teacher.memory', panel: 'MemoryPage', requiresCourse: true,
    routePrefix: null, tools: [], skills: [], files: ['autonomy-page.js', 'memory-page.js'],
  },
  {
    id: 'curriculum', labelKey: 'teacher.curriculum', panel: 'CurriculumPage', requiresCourse: true,
    routePrefix: null, tools: [], skills: [], files: ['curriculum-page.js'],
  },
  {
    id: 'policy', labelKey: 'teacher.policy', panel: 'PolicyPage', requiresCourse: true,
    routePrefix: null, tools: [], skills: [], files: ['scene-page.js', 'policy-page.js'],
  },
  {
    id: 'graph', labelKey: 'teacher.graph', panel: 'GraphPage', requiresCourse: true,
    routePrefix: null, tools: [], skills: [], files: ['relation-page.js', 'global-page.js', 'course-roadmap.js', 'graph-review.js', 'graph-edit.js'],
  },
]

// Keep the first owner of every public name. A rejected module cannot reserve
// names and accidentally shadow a later valid descriptor.
export function validateRegistry(entries, report = message => { throw new Error(message) }) {
  const owners = new Map([
    ['route:/dsh-teacher/courses', 'shell'],
    ['storage:dsh-teacher/courses', 'shell'],
    ['namespace:dsh-teacher', 'shell'],
  ])
  const accepted = []
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      report('Invalid module descriptor')
      continue
    }
    const { id, labelKey, panel, routePrefix, storage, tools, skills, files } = entry
    if (typeof id !== 'string' || typeof panel !== 'string'
        || (entry.activate !== undefined && typeof entry.activate !== 'function')
        || (routePrefix !== null && typeof routePrefix !== 'string')
        || typeof entry.requiresCourse !== 'boolean'
        || !/^[a-z][a-z0-9-]*$/.test(id) || labelKey !== 'teacher.' + id
        || !/^[A-Z][A-Za-z0-9]*Page$/.test(panel)
        || (routePrefix !== null && !/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(routePrefix))
        || ![files, tools, skills].every(Array.isArray)
        || [...tools, ...skills].some(name => typeof name !== 'string' || !/^[a-z][a-z0-9_-]*$/.test(name))
        || (storage !== undefined && (!storage || typeof storage !== 'object'
          || typeof storage.dir !== 'string' || typeof storage.namespace !== 'string'))
        || files.some(file => typeof file !== 'string' || !/^[a-z0-9-]+\.js$/.test(file))
        || (storage && (!/^[a-z0-9-]+$/.test(storage.namespace)
          || !/^[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(storage.dir)))) {
      report('Invalid module ' + id)
      continue
    }
    const keys = ['module:' + id, 'panel:' + panel, ...tools.map(name => 'tool:' + name),
      ...skills.map(name => 'skill:' + name), ...files.map(name => 'source:' + name)]
    if (routePrefix) keys.push('route:' + routePrefix)
    if (storage) keys.push('namespace:' + storage.namespace, 'storage:' + storage.dir)
    const conflict = keys.find((key, index) => owners.has(key) || keys.indexOf(key) !== index)
      ?? [...owners.keys()].find(key => /^(route|storage):/.test(key)
        && keys.some(other => other.startsWith(key + '/') || key.startsWith(other + '/')))
    if (conflict) {
      report(id + ' conflicts with ' + (owners.get(conflict) || id) + ' on ' + conflict)
      continue
    }
    for (const key of keys) owners.set(key, id)
    accepted.push(Object.freeze({ ...entry, files: Object.freeze([...files]),
      tools: Object.freeze([...tools]), skills: Object.freeze([...skills]),
      ...(storage ? { storage: Object.freeze({ ...storage }) } : {}) }))
  }
  return accepted
}
