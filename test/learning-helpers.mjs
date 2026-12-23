/**
 * Self-contained support for the v1.2 learning-history test suites.
 *
 * Nothing here touches the real DSH_HOME, a real browser or a real network:
 * `loadClient` materializes the generated `client.js` bundle in a `node:vm`
 * context (the same technique as `test/client.test.js`) with an injectable
 * `window.localStorage`, `fetch`, and arbitrary globals, and returns helpers
 * that call the bundle's top-level functions or its `__test` components.
 *
 * The attempt/deck fixtures are plain data; tests override only the fields
 * they care about, so each test reads against the frozen contract rather than
 * against an implementation detail.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

export const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

export const HISTORY_KEY = 'dsh-quiz:history:v1'
export const HISTORY_BACKUP_KEY = 'dsh-quiz:history:v1:backup'
export const LEGACY_STATE_KEY = 'dsh-quiz:state:v1'
export const FOLDER_KEY = 'dsh-quiz:folders:v1'

export const DAY = 24 * 60 * 60 * 1000

/** A fixed instant used as `now` everywhere; tests never read the wall clock. */
export const NOW = Date.UTC(2026, 0, 15, 12, 0, 0)

/**
 * In-memory `localStorage` double with runtime failure switches.
 *
 * `storage` is what the client sees. Mutate `failures.*` between calls:
 *   failures.read / write / remove  -> boolean hard failure
 *   failures.failRead(key)          -> throw for one key
 *   failures.failWrite(key, value)  -> throw for one write (key + payload)
 *   failures.quota                  -> throw QuotaExceededError on every write
 * `quotaBytes` rejects a write whose total stored size would exceed it.
 */
export function memoryStorage({ initial = {}, quotaBytes = Infinity } = {}) {
  const map = new Map(Object.entries(initial).map(([key, value]) => [String(key), String(value)]))
  const failures = {
    read: false,
    write: false,
    remove: false,
    quota: false,
    failRead: null,
    failWrite: null,
    failRemove: null,
  }
  const quotaBytesLimit = { value: quotaBytes }
  const stats = { reads: 0, writes: 0, removes: 0 }

  const quotaError = () => {
    const error = new Error('quota exceeded')
    error.name = 'QuotaExceededError'
    return error
  }
  const usedBytes = () => {
    let total = 0
    for (const [key, value] of map) total += Buffer.byteLength(key) + Buffer.byteLength(value)
    return total
  }

  const storage = {
    get length() {
      return map.size
    },
    key(index) {
      return [...map.keys()][index] ?? null
    },
    getItem(key) {
      stats.reads += 1
      const name = String(key)
      if (failures.read || failures.failRead?.(name)) throw new Error('storage unavailable')
      return map.has(name) ? map.get(name) : null
    },
    setItem(key, value) {
      stats.writes += 1
      const name = String(key)
      const text = String(value)
      if (failures.write || failures.failWrite?.(name, text)) throw new Error('storage unavailable')
      if (failures.quota) throw quotaError()
      const previous = map.has(name)
        ? Buffer.byteLength(name) + Buffer.byteLength(map.get(name))
        : 0
      const next = usedBytes() - previous + Buffer.byteLength(name) + Buffer.byteLength(text)
      if (next > quotaBytesLimit.value) throw quotaError()
      map.set(name, text)
    },
    removeItem(key) {
      stats.removes += 1
      const name = String(key)
      if (failures.remove || failures.failRemove?.(name)) throw new Error('storage unavailable')
      map.delete(name)
    },
    clear() {
      map.clear()
    },
  }

  return {
    storage,
    failures,
    stats,
    quotaBytesLimit,
    /** Read the raw stored string (or null), bypassing failure switches. */
    peek(key) {
      return map.has(String(key)) ? map.get(String(key)) : null
    },
    /** Seed a raw value, bypassing failure switches and quotas. */
    seed(key, value) {
      map.set(String(key), String(value))
    },
    unseed(key) {
      map.delete(String(key))
    },
    /** Snapshot of every stored key/value. */
    dump() {
      return Object.fromEntries(map)
    },
  }
}

/**
 * Materialize the built client bundle.
 *
 * @param {object} [options]
 * @param {ReturnType<typeof memoryStorage>|object} [options.memory] memory
 *   storage double (its `.storage` is installed), or pass `storage` directly.
 * @param {object} [options.storage] a bare localStorage-like object.
 * @param {Function} [options.fetch] fetch replacement (defaults to a loud stub).
 * @param {Function} [options.confirm] window.confirm replacement (default true).
 * @param {object} [options.primitives] DSH UI primitive stub (default MarkdownText).
 * @param {object} [options.globals] extra globals for both the context and window.
 */
export function loadClient(options = {}) {
  const source = readFileSync(join(ROOT, 'client.js'), 'utf8')
  const memory = options.memory ?? memoryStorage()
  const localStorage = options.storage ?? memory.storage ?? memory
  const confirmFn = options.confirm ?? (() => true)
  const fetchFn = options.fetch ?? (async () => {
    throw new Error('unexpected network request in a learning test')
  })
  const primitives = options.primitives === undefined ? { MarkdownText() {} } : options.primitives

  let config = null
  const registrations = []
  const styleTags = []
  const requires = []

  const baseWindow = {
    __ModuleLoader__: {
      load(candidate) {
        config = candidate
      },
    },
    location: { href: 'http://127.0.0.1:3080/' },
    localStorage,
    confirm: confirmFn,
    fetch: fetchFn,
    setTimeout,
    clearTimeout,
  }
  const document = {
    currentScript: null,
    createElement() {
      const tag = { dataset: {}, textContent: '', remove() {}, setAttribute() {} }
      styleTags.push(tag)
      return tag
    },
    head: { appendChild() {} },
  }
  const context = vm.createContext({
    window: baseWindow,
    document,
    console,
    URL,
    localStorage,
    fetch: fetchFn,
    setTimeout,
    clearTimeout,
    structuredClone,
    ...options.globals,
  })
  // Extra globals are visible both bare and through `window`.
  for (const [name, value] of Object.entries(options.globals ?? {})) {
    baseWindow[name] = value
  }

  vm.runInContext(source, context, { filename: 'client.js' })
  if (!config) throw new Error('client.js did not register a module loader config')

  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    Fragment: 'Fragment',
    useCallback: (fn) => fn,
    useEffect() {},
    useLayoutEffect() {},
    useMemo: (fn) => fn(),
    useRef: (initial) => ({ current: initial }),
    useState: (value) => [typeof value === 'function' ? value() : value, () => {}],
    useReducer: (reducer, initial, init) => [typeof init === 'function' ? init(initial) : initial, () => {}],
    useSyncExternalStore: (subscribe, snapshot) => snapshot(),
  }

  const exported = config.factory((name) => {
    requires.push(name)
    if (name === 'react') return react
    if (name === '@deepseek-ai/dsh-client-ui-primitives') {
      if (primitives === null) throw new Error('module unavailable')
      return primitives
    }
    throw new Error(`unexpected require(${name})`)
  })

  const ctx = {
    effect(fn) {
      return fn()
    },
    locale: {
      register(namespace, dictionaries) {
        registrations.push(['locale', namespace, Object.keys(dictionaries)])
        return () => {}
      },
      bind() {
        return (key) => key
      },
    },
    slots: {
      inject(name, fn) {
        fn()
      },
      register(definition, component) {
        registrations.push(['slot', definition.name, definition.key ?? definition.id, typeof component])
        return () => {}
      },
    },
    layout: {
      selectPanel() {},
    },
  }
  exported.apply(ctx)

  const run = (expression) => vm.runInContext(expression, context, { filename: 'learning-test.js' })
  const runJson = (expression) => {
    const value = run(expression)
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
  }
  /** Call a top-level bundle function by name with host arguments. */
  const call = (name, ...args) => {
    const fn = run(name)
    if (typeof fn !== 'function') throw new TypeError(`${name} is not a function in the bundle`)
    return fn(...args)
  }
  const callJson = (name, ...args) => {
    const value = call(name, ...args)
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
  }

  return {
    config,
    exported,
    context,
    registrations,
    styleTags,
    requires,
    run,
    runJson,
    call,
    callJson,
    storage: localStorage,
    memory: options.storage ? null : memory,
    /** Assign a global visible both bare and through window. */
    setGlobal(name, value) {
      context[name] = value
      baseWindow[name] = value
    },
  }
}

/** A question with diagnosis metadata on its distractors. */
export function sampleQuestion(overrides = {}) {
  return {
    id: 'q1',
    topic: '梯度下降',
    level: '基础·概念',
    prompt: '学习率过大时，训练最可能怎样？',
    inputs: [],
    conditions: '',
    options: [
      { kind: 'text', text: '震荡甚至发散', diagnosis: { id: 'lr-too-large', knowledgeId: 'gd.learning-rate', label: '学习率过大', category: 'condition' } },
      { kind: 'text', text: '必然收敛', diagnosis: { id: 'always-converges', knowledgeId: 'gd.convergence', label: '误以为必然收敛', category: 'concept' } },
      { kind: 'text', text: '梯度恒为零', diagnosis: { id: 'zero-gradient', knowledgeId: 'gd.gradient', label: '混淆梯度为零', category: 'concept' } },
    ],
    answer: 0,
    formula: '梯度更新：$\\theta_{t+1} = \\theta_t - \\eta \\nabla L$',
    steps: [{ title: '第 1 步 · 看更新幅度', body: '学习率过大时单步跨过极小值点，损失来回震荡甚至发散。' }],
    pitfall: '不要把“学习率大”直接等同于收敛更快。',
    ...overrides,
  }
}

/** A minimal deck carrying one sample question. */
export function sampleDeck(overrides = {}) {
  const questions = overrides.questions ?? [sampleQuestion()]
  return {
    version: 1,
    id: 'deck-a',
    title: '优化方法小测',
    subject: '机器学习',
    description: '梯度下降与学习率',
    notes: [],
    questions,
    ...overrides,
  }
}

/** A fixed, internally consistent attempt fixture. */
export function makeAttempt(overrides = {}) {
  return {
    schemaVersion: 1,
    id: 'att-1',
    deckId: 'deck-a',
    questionId: 'q1',
    // Matches the bundle's strict stored-version pattern `qfv1:<16 hex>`.
    questionVersion: 'qfv1:0123456789abcdef',
    subject: '机器学习',
    topic: '梯度下降',
    knowledgeIds: [],
    selected: [0],
    correctAnswers: [0],
    isCorrect: true,
    confidence: null,
    submittedAt: 1_000_000,
    attemptNumber: 1,
    mode: 'practice',
    explanationViewedBefore: false,
    misconceptionIds: [],
    ...overrides,
  }
}

/** Recursively freeze an object/array so accidental mutation throws in ESM. */
export function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.freeze(value)
  for (const key of Object.keys(value)) deepFreeze(value[key])
  return value
}

/** Visit every React-stub element in a tree (arrays and children included). */
export function walkTree(node, visit) {
  if (node === null || node === undefined || typeof node === 'boolean') return
  if (Array.isArray(node)) {
    for (const child of node) walkTree(child, visit)
    return
  }
  if (typeof node !== 'object') return
  visit(node)
  if (node.children !== undefined) walkTree(node.children, visit)
}

/** Every element whose props satisfy `predicate(element)`. */
export function collectElements(tree, predicate) {
  const out = []
  walkTree(tree, (node) => {
    if (node.type !== undefined && predicate(node)) out.push(node)
  })
  return out
}

/** Concatenated string children (ignores prop values such as aria-label). */
export function textContent(tree) {
  const parts = []
  const visit = (node) => {
    if (node === null || node === undefined || typeof node === 'boolean') return
    if (typeof node === 'string' || typeof node === 'number') {
      parts.push(String(node))
      return
    }
    if (Array.isArray(node)) {
      for (const child of node) visit(child)
      return
    }
    if (typeof node === 'object' && node.children !== undefined) visit(node.children)
  }
  visit(tree)
  return parts.join('')
}

/** True when any element in the tree carries a dangerous raw-HTML prop. */
export function hasRawHtmlProp(tree) {
  let found = false
  walkTree(tree, (node) => {
    const props = node.props ?? {}
    if (props.dangerouslySetInnerHTML !== undefined) found = true
    if (typeof props.innerHTML === 'string') found = true
  })
  return found
}
