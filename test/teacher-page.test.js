import test from 'node:test'
import assert from 'node:assert/strict'
import {
  HISTORY_KEY, collectElements, hasRawHtmlProp, loadClient, memoryStorage,
  sampleDeck, sampleQuestion, makeAttempt, textContent,
} from './learning-helpers.mjs'

const ACTIVE = 'dsh-teacher:activeCourse'
const PROGRESS = 'dsh-quiz:state:v1'
const settle = () => new Promise(resolve => setImmediate(resolve))
const elements = (tree, type) => collectElements(tree, item => item.type === type)
const component = (tree, name) => collectElements(tree, item => item.type?.name === name)[0]
const action = (tree, text) => elements(tree, 'button').find(item => textContent(item) === text)

function fixture() {
  const course = {
    id: 'os', title: 'Operating systems', subjectAliases: ['OS'],
    description: '<img src=x> private course', deckIds: ['intro'], materials: [],
  }
  const intro = sampleDeck({
    id: 'intro', title: 'Paging', subject: 'OS', notes: [{ title: 'Read', body: 'Course note' }],
    questions: [
      sampleQuestion({ id: 'first', knowledgeIds: ['os.first'] }),
      sampleQuestion({ id: 'later', knowledgeIds: ['os.next'] }),
    ],
  })
  const other = sampleDeck({ id: 'extra', subject: 'Math', title: 'Linear algebra' })
  return { ok: true, courses: [course], decks: [intro, other], unassigned: ['extra'], errors: [] }
}

function mount({ language = 'zh', initial = {}, respond = () => fixture(), globals = {}, memoize = false } = {}) {
  const calls = []
  const memory = memoryStorage({ initial })
  const client = loadClient({
    memory, globals,
    fetch: async (url, options) => {
      calls.push({ url, options })
      const result = await respond(url, options)
      return { ok: result.ok, json: async () => result }
    },
  })
  const labels = client.run(language)
  const t = (key, params = {}) => {
    assert.equal(typeof labels[key], 'string', 'missing ' + language + ' string ' + key)
    return labels[key].replace(/\{(\w+)\}/g, (_, name) => String(params[name]))
  }

  // The shell only needs a mount effect. Render module boundaries without
  // mounting a second application or writing QuizPage's own progress.
  const state = new Map()
  let slots, cursor
  const effects = []
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    Fragment: 'Fragment',
    useCallback: fn => fn,
    useMemo(fn, deps) {
      if (!memoize || !deps) return fn()
      const index = cursor++
      const prev = slots[index]
      if (prev?.deps.length === deps.length && deps.every((item, i) => Object.is(item, prev.deps[i]))) {
        return prev.value
      }
      slots[index] = { deps, value: fn() }
      return slots[index].value
    },
    useEffect(fn) {
      if (slots[cursor++] === undefined) {
        slots[cursor - 1] = true
        effects.push(fn)
      }
    },
    useRef: value => react.useState(() => ({ current: value }))[0],
    useState(initialValue) {
      const store = slots
      const index = cursor++
      if (!(index in store)) store[index] = typeof initialValue === 'function' ? initialValue() : initialValue
      return [store[index], value => {
        store[index] = typeof value === 'function' ? value(store[index]) : value
      }]
    },
  }
  const ui = client.config.factory(name => {
    if (name === 'react') return react
    if (name === '@deepseek-ai/dsh-client-ui-primitives') return { MarkdownText() {} }
    throw new Error(name)
  }).__test
  function render(type, props) {
    if (!state.has(type)) state.set(type, [])
    slots = state.get(type)
    cursor = 0
    const tree = type(props)
    for (const fn of effects.splice(0)) fn()
    return tree
  }
  const page = () => render(ui.TeacherPage, { t, onBack() {} })
  const form = () => {
    const node = component(page(), 'TeacherCourseForm')
    return render(node.type, node.props)
  }
  const click = key => {
    const node = action(page(), t(key)) || elements(page(), 'button')
      .find(item => elements(item, 'strong').some(title => textContent(title) === t(key)))
    assert.ok(node, key)
    assert.notEqual(node.props.disabled, true)
    node.props.onClick()
  }
  page()
  function tutorial() {
    const node = component(page(), 'TutorialPage')
    return render(node.type, node.props)
  }
  function record() {
    const node = component(page(), 'MemoryPage')
    return render(node.type, node.props)
  }
  function planner() {
    const node = component(page(), 'CurriculumPage')
    return render(node.type, node.props)
  }
  function policy() {
    const node = component(page(), 'PolicyPage')
    return render(node.type, node.props)
  }
  function lab() {
    const node = component(page(), 'LabPage')
    return render(node.type, node.props)
  }
  function peer() {
    const node = component(lab(), 'PeerPage')
    return render(node.type, node.props)
  }
  function journey() {
    const node = component(page(), 'CourseJourney')
    return render(node.type, node.props)
  }
  function graph() {
    const node = component(page(), 'GraphPage')
    const view = render(node.type, node.props)
    const explorer = component(view, 'RelationExplorer')
    return explorer ? render(explorer.type, explorer.props) : view
  }
  function world() {
    const node = component(page(), 'GlobalGraphPage')
    return render(node.type, node.props)
  }
  function roadmap() {
    const node = component(world(), 'CourseRoadmap')
    return render(node.type, node.props)
  }
  function explorer() {
    const node = component(world(), 'RelationExplorer')
    return render(node.type, node.props)
  }
  return { t, calls, memory, page, form, click, tutorial, record, planner, policy, lab, peer, journey, graph, world, explorer, roadmap }
}

test('course navigation preserves legacy answers and history, scopes suggestions and refreshes on return', async () => {
  const progress = JSON.stringify({ v: 2, answers: { intro: { first: 0 } }, mistakes: {} })
  const history = JSON.stringify({ schemaVersion: 2, events: [] })
  for (const language of ['zh', 'en']) {
    const { page, t, click, calls, memory } = mount({ language, initial: { [PROGRESS]: progress, [HISTORY_KEY]: history } })
    await settle()
    const home = page()
    assert.ok(textContent(home).includes('Linear algebra'))
    assert.ok(textContent(home).includes(t('teacher.progress', { done: 1, total: 2 })))
    assert.ok(!action(home, t('teacher.notes')))
    assert.ok(!action(home, t('teacher.curriculum')))
    elements(home, 'button').find(item => textContent(item).includes('Operating systems')).props.onClick()
    assert.equal(memory.peek(ACTIVE), 'os')
    assert.equal(hasRawHtmlProp(page()), false)
    assert.ok(textContent(page()).includes('<img src=x>'))
    assert.equal(textContent(page()).includes('Linear algebra'), false)
    click('teacher.begin')
    const quiz = component(page(), 'QuizPage')
    assert.equal(quiz.props.course.id, 'os')
    assert.equal(quiz.props.initialTarget.deckId, 'intro')
    assert.equal(quiz.props.initialTarget.questionId, 'later')
    quiz.props.onBack()
    await settle()
    assert.equal(calls.length, 2)
    click('teacher.policy')
    const policy = component(page(), 'PolicyPage')
    assert.equal(policy.props.course.id, 'os')
    policy.props.onLaunch('tutorial', { title: 'Mutex', knowledgeId: 'os.mutex', materialId: null }, null, 'ask')
    assert.equal(component(page(), 'TutorialPage').props.suggestedAction, 'ask')
    component(page(), 'TutorialPage').props.onBack()
    assert.ok(component(page(), 'PolicyPage'))
    click('teacher.curriculum')
    const planner = component(page(), 'CurriculumPage')
    assert.equal(planner.props.course.id, 'os')
    planner.props.onLaunch('tutorial', { title: 'Mutex', knowledgeId: 'os.mutex', materialId: null })
    const lesson = component(page(), 'TutorialPage')
    assert.equal(lesson.props.objective.knowledgeId, 'os.mutex')
    lesson.props.onBack()
    assert.ok(component(page(), 'CurriculumPage'))
    click('teacher.memory')
    assert.equal(component(page(), 'MemoryPage').props.course.id, 'os')
    click('teacher.tutorial')
    assert.equal(component(page(), 'TutorialPage').props.course.id, 'os')
    click('teacher.lab')
    assert.ok(component(page(), 'LabPage'))
    click('teacher.notes')
    const notes = component(page(), 'NotesPage')
    assert.equal(notes.props.decks.length, 1)
    assert.equal(notes.props.decks[0].id, 'intro')
    notes.props.onBack()
    await settle()
    click('teacher.courses')
    assert.equal(memory.peek(ACTIVE), null)
    click('teacher.allQuiz')
    assert.equal(component(page(), 'QuizPage').props.course, null)
    assert.equal(memory.peek(PROGRESS), progress)
    assert.equal(memory.peek(HISTORY_KEY), history)
    assert.ok(calls.every(call => call.url.endsWith('/dsh-teacher/courses') && !call.options.body))
  }
})

test('a restored course can open notes from deck cards without material files', async () => {
  const initial = { [ACTIVE]: 'os', [PROGRESS]: JSON.stringify({ answers: { intro: { first: 0, later: 1 } } }) }
  const { page, t, click } = mount({ initial })
  await settle()
  assert.ok(textContent(page()).includes(t('teacher.action.read')))
  click('teacher.notes')
  assert.equal(component(page(), 'NotesPage').props.course.id, 'os')
})

test('stale preference falls back to overview, lab needs no course and works with storage disabled', async () => {
  const data = { ...fixture(), courses: [], decks: [], unassigned: [] }
  const { page, t, click, memory } = mount({ initial: { [ACTIVE]: 'deleted' }, respond: () => data })
  memory.failures.write = true
  await settle()
  assert.ok(textContent(page()).includes(t('teacher.empty')))
  click('teacher.lab')
  assert.equal(component(page(), 'LabPage').props.course, null)
  assert.equal(action(page(), t('teacher.notes')), undefined)
  click('teacher.return')
  await settle()
  assert.ok(textContent(page()).includes(t('teacher.courses')))
})

test('course creation validates IDs, deduplicates aliases and reloads only after the explicit save', async () => {
  const data = fixture()
  const { page, click, form, calls, t, memory } = mount({
    respond: (url, options) => {
      if (!url.endsWith('/create')) return data
      data.courses.push({ ...JSON.parse(options.body), deckIds: [], materials: [] })
      return { ok: true }
    },
  })
  await settle()
  click('teacher.create')
  const values = { id: 'nul', title: ' Math ', description: ' ', subjectAliases: 'Math， Algebra, Math' }
  const submit = () => form().props.onSubmit({
    preventDefault() {}, currentTarget: { elements: { namedItem: key => ({ value: values[key] }) } },
  })
  submit()
  assert.ok(textContent(form()).includes(t('teacher.invalid')))
  assert.equal(calls.length, 1)
  values.id = 'math'
  submit()
  submit()
  await settle()
  assert.equal(calls.length, 3)
  assert.equal(calls[1].options.method, 'POST')
  assert.deepEqual(JSON.parse(calls[1].options.body), { id: 'math', title: 'Math', subjectAliases: ['Math', 'Algebra'] })
  assert.equal(memory.peek(ACTIVE), 'math')
  assert.equal(elements(page(), 'h1').map(textContent)[0], 'Math')
})

test('overview errors keep all-decks entry available and support retry', async () => {
  let fail = true
  const { click, page, t } = mount({ respond: () => fail ? { ok: false, code: 'unavailable' } : fixture() })
  await settle()
  assert.ok(textContent(page()).includes(t('teacher.failed')))
  assert.ok(action(page(), t('teacher.allQuiz')))
  fail = false
  click('refresh.retry')
  await settle()
  assert.ok(textContent(page()).includes('Operating systems'))
})

test('interactive tutorial renders in both locales, suppresses duplicate actions and invalidates stale copies', async () => {
  for (const language of ['zh', 'en']) {
    const key = 'dsh-teacher:tutorial:v1'
    const copies = []
    const { click, tutorial, memory, t } = mount({
      language, initial: { [ACTIVE]: 'os' }, globals: {
        FormData: Map, navigator: { clipboard: { writeText: s => copies.push(s) } },
      },
    })
    await settle()
    click('teacher.tutorial')
    tutorial()
    await settle()
    const button = id => elements(tutorial(), 'button').find(node => node.props['data-action'] === id)
    const fields = [['goal', 'Mutex'], ['topic', 'os.mutex'], ['save', 'on']]
    const submit = elements(tutorial(), 'form')[0].props.onSubmit
    submit({ preventDefault() {}, currentTarget: fields })
    submit({ preventDefault() {}, currentTarget: fields })
    await settle()
    const events = () => JSON.parse(memory.peek(key)).events
    assert.equal(events().length, 1)
    const answer = elements(tutorial(), 'textarea').find(node => node.props.name === 'answer')
    answer.props.onChange({ target: { value: 'PRIVATE ANSWER' } })
    const respond = button('respond').props.onClick
    respond()
    respond()
    await settle()
    assert.equal(events().length, 2)
    assert.doesNotMatch(memory.peek(key), /PRIVATE/)
    button('send').props.onClick()
    await settle()
    button('copy').props.onClick()
    await settle()
    assert.equal(copies.length, 1)
    assert.doesNotMatch(copies[0], /PRIVATE/)
    memory.unseed(key)
    button('copy').props.onClick()
    await settle()
    assert.equal(copies.length, 1)
    assert.ok(textContent(tutorial()).includes(t('tutorial.conflict')))
    assert.equal(button('copy'), undefined)
    assert.equal(memory.peek(HISTORY_KEY), null)
  }
})

test('course memory reads without saving and supports explicit editing and withdrawal in both languages', async () => {
  for (const language of ['zh', 'en']) {
    const key = 'dsh-teacher:memory:v1'
    const { click, record, memory } = mount({
      language, initial: { [ACTIVE]: 'os' }, globals: { confirm: () => true },
    })
    await settle()
    click('teacher.memory')
    record()
    await settle()
    assert.equal(memory.peek(key), null)
    const goal = () => elements(record(), 'input').find(item => item.props.name === 'goal')
    const save = value => {
      goal().props.onChange({ target: { value } })
      assert.equal(hasRawHtmlProp(record()), false)
      elements(record(), 'form')[0].props.onSubmit({ preventDefault() {} })
      return settle()
    }
    await save('Mutex')
    await save('GQA <img src=x>')
    assert.equal(JSON.parse(memory.peek(key)).profiles[0].revision, 2)
    assert.equal(goal().props.value, 'GQA <img src=x>')
    elements(record(), 'button').find(item => item.props['data-memory'] === 'retract').props.onClick()
    await settle()
    assert.equal(memory.peek(key), null)
    assert.equal(memory.peek(HISTORY_KEY), null)
  }
})

test('queued Quiz deletion checks course assignment after acquiring the history lock', async () => {
  const client = loadClient()
  const event = client.callJson('toQuizAttemptEvent', makeAttempt({ deckId: 'intro' }))
  const raw = client.callJson('serializeLearningStore', [event])
  const data = fixture()
  let release
  const locks = { request(key, work) {
    assert.equal(key, HISTORY_KEY)
    return new Promise(resolve => { release = () => resolve(work()) })
  } }
  const { click, memory, record, t } = mount({
    initial: { [ACTIVE]: 'os', [HISTORY_KEY]: raw },
    globals: { confirm: () => true, navigator: { locks } }, respond: () => data,
  })
  await settle()
  click('teacher.memory')
  record()
  await settle()
  elements(record(), 'button').find(node => node.props['data-memory'] === 'removeQuiz').props.onClick()
  await settle()
  data.courses[0] = { ...data.courses[0], deckIds: [] }
  data.decks[0].courseId = 'other'
  release()
  await settle()
  assert.equal(memory.peek(HISTORY_KEY), raw)
  assert.ok(textContent(record()).includes(t('memory.changedScope')))
})

test('course plan opens a goal, permits manual progress and undo, and rejects stale course assignments', async () => {
  for (const language of ['zh', 'en']) {
    const key = 'dsh-teacher:curriculum:v1'
    const data = fixture()
    const { page, planner, click, memory, t } = mount({
      language, initial: { [ACTIVE]: 'os' }, respond: () => data, globals: { FormData: Map },
    })
    await settle()
    click('teacher.curriculum')
    planner()
    await settle()
    const action = id => elements(planner(), 'button').find(node => node.props['data-plan'] === id)
    const plan = () => JSON.parse(memory.peek(key)).plans[0]
    assert.equal(memory.peek(key), null)
    action('add').props.onClick()
    const form = elements(planner(), 'form').find(node => node.props.className === 'plan-form')
    form.props.onSubmit({ preventDefault() {}, currentTarget: [
      ['title', 'Study paging'], ['topic', 'os.first'], ['material', ''], ['activity', 'tutorial'],
    ] })
    await settle()
    assert.equal(plan().objectives[0].state, 'pending')
    const state = elements(planner(), 'select').find(node => node.props.name === 'state')
    state.props.onChange({ target: { value: 'done' } })
    await settle()
    assert.equal(plan().objectives[0].state, 'done')
    action('undo').props.onClick()
    await settle()
    assert.equal(plan().objectives[0].state, 'pending')
    assert.equal(memory.peek(HISTORY_KEY), null)
    action('start').props.onClick()
    await settle()
    const lesson = component(page(), 'TutorialPage')
    assert.equal(lesson.props.objective.title, 'Study paging')
    lesson.props.onBack()
    const session = loadClient().callJson('startTutorial', {
      sessionId: 'tut-old', courseId: 'os', goal: 'Other goal', topicKnowledgeIds: ['os.first'], materialRefs: [],
    }, Date.now())
    const tutorial = { schemaVersion: 1, sessions: [session.session], events: [session.event] }
    memory.seed('dsh-teacher:tutorial:v1', JSON.stringify(tutorial))
    action('start').props.onClick()
    await settle()
    assert.ok(textContent(planner()).includes(t('curriculum.activeLesson')))
    memory.unseed('dsh-teacher:tutorial:v1')
    data.courses[0] = { ...data.courses[0], deckIds: [] }
    action('start').props.onClick()
    await settle()
    assert.ok(textContent(planner()).includes(t('curriculum.stale')))
    assert.equal(memory.peek(HISTORY_KEY), null)
  }
})

test('policy respects live course scope and falls back to no log for future data', async () => {
  const planKey = 'dsh-teacher:curriculum:v1'
  const logKey = 'dsh-teacher:policy:v1'
  const plan = { schemaVersion: 1, courseId: 'os', revision: 1, updatedAt: 1, minutes: 30,
    objectives: [{ id: 'a', knowledgeId: 'os.first', title: 'Paging', state: 'pending',
      materialId: null, activity: 'quiz' }], relations: [], undo: null }
  for (const language of ['zh', 'en']) {
    const makeData = () => {
      const data = fixture()
      data.decks[0].questions[0].variant = { type: 'transfer' }
      return data
    }
    let data = makeData()
    const initial = { [ACTIVE]: 'os', [planKey]: JSON.stringify({ schemaVersion: 1, plans: [plan] }) }
    const { policy, page, memory, click, t } = mount({ initial, language, respond: () => data })
    await settle()
    click('teacher.policy')
    const control = id => elements(policy(), 'button').find(n => n.props['data-policy'] === id)
    const record = () => elements(policy(), 'input').find(n => n.props.value === 'record')
    record().props.onChange({ target: { checked: true } })
    data = makeData()
    data.decks[0].questions[0].prompt = 'Changed'
    control('open').props.onClick()
    await settle()
    assert.equal(memory.peek(logKey), null)
    assert.ok(textContent(policy()).includes(t('policy.catalogue')))
    data = makeData()
    memory.storage.setItem(logKey, '{"schemaVersion":2}')
    control('refresh').props.onClick()
    assert.equal(record().props.checked, false)
    assert.equal(record().props.disabled, true)
    control('open').props.onClick()
    await settle()
    assert.equal(component(page(), 'QuizPage').props.initialTarget.questionId, 'first')
    assert.equal(memory.peek(logKey), '{"schemaVersion":2}')
  }
})

test('a change to the goal while waiting on a log lock cancels launch', async () => {
  const key = 'dsh-teacher:curriculum:v1'
  const plan = { schemaVersion: 1, courseId: 'os', revision: 1, updatedAt: 1, minutes: 30,
    objectives: [{ id: 'a', knowledgeId: 'os.first', title: 'Paging', state: 'pending',
      materialId: null, activity: 'tutorial' }], relations: [], undo: null }
  const raw = JSON.stringify({ schemaVersion: 1, plans: [plan] })
  let release
  const locks = { request: (_, run) => new Promise(resolve => { release = () => resolve(run()) }) }
  const { policy, click, memory, t } = mount({ initial: { [ACTIVE]: 'os', [key]: raw },
    globals: { navigator: { locks } } })
  await settle()
  click('teacher.policy')
  elements(policy(), 'input').find(n => n.props.value === 'record').props.onChange({ target: { checked: true } })
  action(policy(), t('policy.open')).props.onClick()
  await settle()
  memory.unseed(key)
  release()
  await settle()
  assert.ok(textContent(policy()).includes(t('policy.stale')))
})

test('switching experiments never relabels a different lab as the original goal', async () => {
  const data = fixture()
  data.decks[0].questions[0].knowledgeIds = ['os.tlb']
  const plan = { schemaVersion: 1, courseId: 'os', revision: 1, updatedAt: 1, minutes: 30,
    objectives: [{ id: 'a', knowledgeId: 'os.tlb', title: 'Predict hits', state: 'pending',
      materialId: null, activity: 'lab' }], relations: [], undo: null }
  const initial = { [ACTIVE]: 'os', 'dsh-teacher:curriculum:v1': JSON.stringify({ schemaVersion: 1, plans: [plan] }) }
  const { lab, click, policy, t } = mount({ initial, respond: () => data })
  await settle()
  click('teacher.policy')
  action(policy(), t('policy.open')).props.onClick()
  await settle()
  for (const [id, panel] of [['tlb', 'TlbPage'], ['coding', 'CodingPage'], ['replacement', 'PageReplacementLab'],
    ['tlb', 'TlbPage']]) {
    action(lab(), t('guided.' + id + '.tab')).props.onClick()
    assert.equal(component(lab(), panel).props.task.courseId, 'os')
    assert.equal(textContent(lab()).includes('Predict hits'), id === 'tlb')
  }
})

const settingsKey = 'dsh-teacher:autonomy:v1'
function settingsRecord(enabled = true) {
  return JSON.stringify({ schemaVersion: 1, profiles: [{
    courseId: 'os', enabled, style: 'direct', challenge: 'gentle', scene: 'game',
    showProgress: false, revision: 1, updatedAt: 1, minutes: 15,
  }] })
}

test('active preferences set overridable policy defaults and hide course progress without editing a plan', async () => {
  const key = 'dsh-teacher:curriculum:v1'
  const plan = { schemaVersion: 1, courseId: 'os', revision: 1, updatedAt: 1, minutes: 30,
    objectives: [{ id: 'a', knowledgeId: 'os.mutex', title: 'Locks', state: 'pending',
      materialId: null, activity: 'tutorial' }], relations: [], undo: null }
  for (const enabled of [true, false]) {
    const data = fixture()
    data.decks[0].questions[0].knowledgeIds = ['os.mutex']
    const initial = { [ACTIVE]: 'os', [key]: JSON.stringify({ schemaVersion: 1, plans: [plan] }),
      [settingsKey]: settingsRecord(enabled) }
    const { policy, click, page, memory } = mount({ initial, respond: () => data })
    await settle()
    assert.equal(elements(page(), 'progress').length, enabled ? 0 : 1)
    click('teacher.policy')
    const minutes = () => elements(policy(), 'input').find(n => n.props.name === 'minutes').props
    const mode = () => elements(policy(), 'select').find(n => n.props.name === 'mode').props
    assert.equal(minutes().value, enabled ? 15 : 30)
    assert.equal(mode().value, enabled ? 'weakness' : 'balanced')
    assert.equal(!!component(policy(), 'ScenePractice'), enabled)
    mode().onChange({ target: { value: 'manual' } })
    minutes().onChange({ target: { value: '20' } })
    assert.equal(mode().value, 'manual')
    assert.equal(minutes().value, '20')
    assert.equal(memory.peek(key), initial[key])
  }
})

test('retracting settings between preview and copy revokes the request without changing the tutorial', async () => {
  const copies = []
  const { click, tutorial, memory } = mount({ initial: { [ACTIVE]: 'os', [settingsKey]: settingsRecord() },
    globals: { FormData: Map, navigator: { clipboard: { writeText: text => copies.push(text) } } } })
  await settle()
  click('teacher.tutorial')
  tutorial()
  await settle()
  elements(tutorial(), 'form')[0].props.onSubmit({ preventDefault() {},
    currentTarget: [['goal', 'Mutex'], ['topic', 'os.mutex']] })
  await settle()
  const button = id => elements(tutorial(), 'button').find(n => n.props['data-action'] === id)
  const share = elements(tutorial(), 'input').find(n => n.props.name === 'preferences')
  assert.equal(share.props.checked, false)
  share.props.onChange({ target: { checked: true } })
  button('send').props.onClick()
  await settle()
  assert.ok(elements(tutorial(), 'textarea').some(n => n.props.value.includes('"scene":"game"')))
  memory.unseed(settingsKey)
  button('copy').props.onClick()
  await settle()
  assert.equal(copies.length, 0)
  assert.equal(button('copy'), undefined)
  assert.ok(button('send'))
})

test('a storage invalidation cannot restore a pending preview after its checkbox was cleared', async () => {
  const copies = []
  let invalidate, release
  let wait = false
  const { click, tutorial } = mount({ initial: { [ACTIVE]: 'os', [settingsKey]: settingsRecord() },
    respond: () => wait ? new Promise(resolve => { release = () => resolve(fixture()) }) : fixture(),
    globals: { FormData: Map, navigator: { clipboard: { writeText: text => copies.push(text) } },
      addEventListener(type, handler) { if (type === 'storage') invalidate = handler } } })
  await settle()
  click('teacher.tutorial')
  tutorial()
  await settle()
  elements(tutorial(), 'form')[0].props.onSubmit({ preventDefault() {},
    currentTarget: [['goal', 'Mutex'], ['topic', 'os.mutex']] })
  await settle()
  const button = id => elements(tutorial(), 'button').find(n => n.props['data-action'] === id)
  const share = () => elements(tutorial(), 'input').find(n => n.props.name === 'preferences')
  share().props.onChange({ target: { checked: true } })
  button('send').props.onClick()
  await settle()
  wait = true
  button('copy').props.onClick()
  await settle()
  invalidate({ key: settingsKey })
  assert.equal(share().props.checked, false)
  release()
  await settle()
  assert.equal(copies.length, 0)
  assert.equal(button('copy'), undefined)
})

test('cross-tab progress visibility updates without discarding the curriculum editor', async () => {
  const listeners = []
  const { page, planner, click, memory } = mount({ initial: { [ACTIVE]: 'os' },
    globals: { addEventListener(type, handler) { if (type === 'storage') listeners.push(handler) } } })
  await settle()
  assert.equal(elements(page(), 'progress').length, 1)
  click('teacher.curriculum')
  planner()
  const editor = () => elements(planner(), 'form').find(n => n.props.className === 'plan-form')
  elements(planner(), 'button').find(n => n.props['data-plan'] === 'add').props.onClick()
  assert.ok(editor())
  for (const enabled of [true, false]) {
    memory.seed(settingsKey, settingsRecord(enabled))
    for (const handler of listeners) handler({ key: settingsKey })
    assert.ok(editor())
    assert.equal(elements(planner(), 'progress').length, enabled ? 0 : 1)
  }
})

test('bounded review is course-only, shows disagreements, requires explicit acceptance and keeps Quiz unchanged', async () => {
  const without = mount()
  await settle()
  without.click('teacher.lab')
  assert.equal(elements(without.lab(), 'button').some(n => n.props['data-lab'] === 'peer'), false)
  for (const language of ['zh', 'en']) {
    const { t, click, lab, peer, calls, memory } = mount({ language, initial: { [ACTIVE]: 'os' } })
    await settle()
    click('teacher.lab')
    action(lab(), t('peer.tab')).props.onClick()
    const control = id => elements(peer(), 'button').find(n => n.props['data-peer'] === id)?.props
    function press(id) {
      const button = control(id)
      assert.ok(button && !button.disabled, id)
      button.onClick()
    }
    const before = memory.stats.writes
    press('demo')
    press('submit')
    press('submit')
    assert.ok(control('accept').disabled)
    assert.ok(textContent(peer()).includes(t('peer.issue.draft')))
    press('revise')
    press('submit')
    press('submit')
    assert.equal(control('revise'), undefined)
    press('accept')
    assert.ok(textContent(peer()).includes(t('peer.accepted')))
    assert.equal(calls.length, 1)
    assert.equal(memory.stats.writes, before)
    assert.equal(memory.peek(HISTORY_KEY), null)
  }
})

test('a clock rollback does not prevent the learner from cancelling review', async () => {
  let now = Date.now()
  const { t, click, lab, peer } = mount({ initial: { [ACTIVE]: 'os' },
    globals: { Date: class extends Date { static now() { return now } } } })
  await settle()
  click('teacher.lab')
  action(lab(), t('peer.tab')).props.onClick()
  const press = id => elements(peer(), 'button').find(n => n.props['data-peer'] === id).props.onClick()
  press('demo')
  now--
  press('cancel')
  assert.ok(textContent(peer()).includes(t('peer.cancelled')))
})

test('course journey scopes the selected goal, returns from teaching, and rejects an out-of-date launch', async () => {
  for (const language of ['en', 'zh']) {
    const key = 'dsh-teacher:curriculum:v1'
    const plan = { schemaVersion: 1, courseId: 'os', revision: 1, updatedAt: 1, minutes: 30,
      objectives: [{ id: 'z', title: 'Study paging', state: 'pending', knowledgeId: 'os.first',
        activity: 'tutorial', materialId: null }], relations: [], undo: null }
    const initial = { [ACTIVE]: 'os', [key]: JSON.stringify({ schemaVersion: 1, plans: [plan] }) }
    const { journey, page, t, policy, memory } = mount({ language, initial })
    await settle()
    const control = id => elements(journey(), 'button').find(n => n.props['data-journey'] === id)
    const select = () => elements(journey(), 'select')[0].props
    assert.equal(select().value, '')
    select().onChange({ target: { value: 'z' } })
    assert.equal(select().value, 'z')
    control('begin').props.onClick()
    await settle()
    const lesson = component(page(), 'TutorialPage')
    assert.equal(lesson.props.objective.title, 'Study paging')
    lesson.props.onBack()
    await settle()
    assert.equal(select().value, 'z')
    control('policy').props.onClick()
    assert.equal(elements(policy(), 'select').find(n => n.props.name === 'goal').props.value, 'z')
    component(page(), 'PolicyPage').props.onBack()
    await settle()
    const cached = control('begin')
    memory.unseed(key)
    cached.props.onClick()
    await settle()
    assert.equal(component(page(), 'TutorialPage'), undefined)
    assert.ok(textContent(journey()).includes(t('policy.stale')))
    assert.equal(memory.peek(HISTORY_KEY), null)
  }
})

test('resuming a prerequisite never offers a shortcut to verify the downstream objective', async () => {
  const data = fixture()
  data.decks[0].knowledgeGraph = [{ id: 'mutex', prerequisites: ['atomic'] }, { id: 'atomic' }]
  data.decks[0].questions = ['mutex', 'atomic'].map(id =>
    sampleQuestion({ id, knowledgeIds: [id], variant: { type: 'transfer' } }))
  const plan = { schemaVersion: 1, courseId: 'os', revision: 1, updatedAt: 1, minutes: 30,
    objectives: [{ id: 'z', title: 'Mutex', state: 'pending', knowledgeId: 'mutex',
      activity: 'tutorial', materialId: null }], relations: [], undo: null }
  const { session, event } = loadClient().callJson('startTutorial', {
    sessionId: 'tut-old', courseId: 'os', goal: 'atomic', topicKnowledgeIds: ['atomic'], materialRefs: [],
  }, Date.now())
  const initial = { [ACTIVE]: 'os',
    'dsh-teacher:curriculum:v1': JSON.stringify({ schemaVersion: 1, plans: [plan] }),
    'dsh-teacher:tutorial:v1': JSON.stringify({ schemaVersion: 1, sessions: [session], events: [event] }) }
  const { journey, t } = mount({ initial, respond: () => data })
  await settle()
  elements(journey(), 'select')[0].props.onChange({ target: { value: 'z' } })
  assert.ok(textContent(journey()).includes(t('policy.reason.session')))
  assert.ok(textContent(journey()).includes('atomic'))
  assert.equal(elements(journey(), 'button').some(n => n.props['data-journey'] === 'verify'), false)
})

test('a course self-check keeps recall, successful transfer and delayed verification separate and local', async () => {
  const plan = { schemaVersion: 1, courseId: 'os', revision: 1, updatedAt: 1, minutes: 30,
    objectives: [{ id: 'a', knowledgeId: 'os.first', title: 'Paging', state: 'pending',
      materialId: null, activity: 'tutorial' }], relations: [], undo: null }
  for (const language of ['zh', 'en']) {
    const initial = { [ACTIVE]: 'os', 'dsh-teacher:curriculum:v1': JSON.stringify({ schemaVersion: 1, plans: [plan] }) }
    const { journey, t, memory, calls } = mount({ language, initial })
    await settle()
    elements(journey(), 'select')[0].props.onChange({ target: { value: 'a' } })
    const check = () => elements(journey(), 'details').find(row => row.props['data-check'])
    const writes = memory.stats.writes
    assert.equal(check().props['data-check'], 'recall')
    assert.equal(elements(check(), 'textarea').length, 1)
    const past = makeAttempt({ id: 'first', deckId: 'intro', questionId: 'earlier', knowledgeIds: ['os.first'],
      submittedAt: Date.now() - 2 * 86400000 })
    const setAttempts = attempts => memory.seed(HISTORY_KEY, JSON.stringify({ schemaVersion: 1, attempts }))
    setAttempts([past])
    assert.equal(check().props['data-check'], 'delayed')
    const recent = { ...past, id: 'second', questionId: 'now', submittedAt: Date.now() - 1000 }
    setAttempts([past, { ...recent, isCorrect: false, selected: [1] }])
    assert.equal(check().props['data-check'], 'repair')
    const changeState = state => memory.seed('dsh-teacher:curriculum:v1', JSON.stringify({ schemaVersion: 1,
      plans: [{ ...plan, objectives: [{ ...plan.objectives[0], state }] }] }))
    for (const state of ['paused', 'skipped']) {
      changeState(state)
      assert.equal(check(), undefined)
    }
    changeState('done')
    assert.equal(check()?.props['data-check'], 'repair')
    assert.equal(elements(journey(), 'button').some(n => n.props['data-journey'] === 'verify'), false)
    setAttempts([past, recent])
    assert.equal(check().props['data-check'], 'transfer')
    assert.ok(textContent(journey()).includes(t('journey.delayedCount', { n: 1 })))
    assert.ok(textContent(journey()).includes(t('journey.transferCount', { n: 0 })))
    memory.seed(HISTORY_KEY, '{')
    assert.equal(check(), undefined)
    assert.equal(calls.length, 1)
    assert.equal(memory.stats.writes, writes)
  }
})

test('unreadable progress never appears as answered or zero on course and deck cards', async () => {
  for (const language of ['zh', 'en']) {
    for (const raw of ['{', '{"v":99,"answers":{"intro":{"first":0}}}',
      '{"v":2,"answers":{"intro":{"first":{"pick":[0]}}}}']) {
      const { t, page, memory } = mount({ language, initial: { [PROGRESS]: raw } })
      await settle()
      const card = elements(page(), 'button').find(n => textContent(n).includes('Operating systems'))
      assert.equal(elements(card, 'progress').length, 0)
      assert.ok(textContent(card).includes(t('teacher.progressUnavailable')))
      card.props.onClick()
      assert.equal(elements(page(), 'progress').length, 0)
      assert.doesNotMatch(textContent(page()), /[01] \/ 2/)
      assert.equal(memory.peek(PROGRESS), raw)
    }
  }
})

test('the all-deck suggestion refreshes when a different tab changes evidence without fetching decks', async () => {
  const listeners = []
  const { page, memory, t, calls } = mount({ memoize: true, globals: {
    addEventListener(type, handler) { if (type === 'storage') listeners.push(handler) },
  } })
  await settle()
  assert.ok(action(page(), t('teacher.begin')))
  for (const key of [PROGRESS, HISTORY_KEY]) {
    memory.seed(key, '{')
    for (const listener of listeners) listener({ key })
    assert.equal(action(page(), t('teacher.begin')), undefined)
    memory.unseed(key)
    for (const listener of listeners) listener({ key })
    assert.ok(action(page(), t('teacher.begin')))
  }
  assert.equal(calls.length, 1)
})

function graphFixture() {
  const data = fixture()
  data.decks[0].knowledgeGraph = [
    { id: 'bits', label: 'Bits' },
    { id: 'address', label: '<b>Address</b>', prerequisites: ['bits'] },
    { id: 'paging', label: 'Virtual memory', prerequisites: ['address'] },
    { id: 'tlb', label: 'Translation cache' },
  ]
  data.decks[1].knowledgeGraph = [{ id: 'elsewhere', label: 'Other course' }]
  return data
}

const graphPlan = JSON.stringify({ schemaVersion: 1, plans: [
  { schemaVersion: 1, courseId: 'os', revision: 1, updatedAt: 1, minutes: 30, objectives: [], undo: null,
    relations: [{ type: 'related', from: 'address', to: 'tlb' },
      { type: 'composition', from: 'bits', to: 'address' }] },
] })
const graphInitial = { [ACTIVE]: 'os', 'dsh-teacher:curriculum:v1': graphPlan }
const graphButton = (tree, id) => elements(tree, 'button').find(n => n.props['data-node'] === id)
const graphField = (tree, name) => elements(tree, 'select').find(n => n.props.name === name).props

test('course diagram renders typed links, focuses neighbors and searches without touching history', async () => {
  for (const language of ['zh', 'en']) {
    const { click, graph, t, calls, memory } = mount({ language, initial: graphInitial, respond: graphFixture })
    await settle()
    const before = memory.stats.writes
    click('teacher.graph')
    const view = graph()
    assert.equal(graphField(view, 'point').value, 'address')
    assert.equal(elements(view, 'path').filter(e => e.props['data-edge']).length, 4)
    assert.equal(hasRawHtmlProp(view), false)
    assert.ok(textContent(view).includes('<b>Address</b>'))
    assert.doesNotMatch(textContent(view), /Other course|elsewhere/)
    graphButton(view, 'paging').props.onClick()
    assert.equal(graphField(graph(), 'point').value, 'paging')
    const search = () => elements(graph(), 'input').find(n => n.props.type === 'search')
    search().props.onChange({ target: { value: '  CACHE ' } })
    assert.equal(graphField(graph(), 'point').value, 'tlb')
    search().props.onChange({ target: { value: 'absent' } })
    assert.ok(textContent(graph()).includes(t('map.empty')))
    assert.equal(memory.stats.writes, before)
    assert.equal(calls.length, 1)
  }
})

test('pinning a goal preserves the full foundation order and explains disconnected starts', async () => {
  const { click, graph, t } = mount({ initial: graphInitial, respond: graphFixture })
  await settle()
  click('teacher.graph')
  graphButton(graph(), 'paging').props.onClick()
  action(graph(), t('graph.pin')).props.onClick()
  const route = key => elements(graph(), 'button').filter(n => n.props['data-route'] === key)
    .map(n => n.props['data-step'])
  assert.deepEqual(route('order'), ['bits', 'address', 'paging'])
  graphField(graph(), 'point').onChange({ target: { value: 'bits' } })
  assert.deepEqual(route('path'), ['bits', 'address', 'paging'])
  graphField(graph(), 'point').onChange({ target: { value: 'tlb' } })
  assert.ok(textContent(graph()).includes(t('graph.unreachable')))
  assert.equal(route('order').length, 3)
  action(graph(), t('graph.unpin')).props.onClick()
  assert.equal(route('order').length, 0)
})

test('search previews have a return point, include exact IDs and bound rendered selectors', async () => {
  const data = graphFixture()
  data.decks[0].knowledgeGraph.push(...Array.from({ length: 500 }, (_, i) => ({ id: 'tag.' + i })))
  const { click, graph } = mount({ initial: graphInitial, respond: () => data })
  await settle()
  click('teacher.graph')
  assert.ok(elements(graph(), 'option').length < 100)
  graphButton(graph(), 'paging').props.onClick()
  const search = elements(graph(), 'input').find(n => n.props.type === 'search')
  search.props.onChange({ target: { value: 'tag.499' } })
  assert.equal(graphField(graph(), 'point').value, 'tag.499')
  elements(graph(), 'button').find(n => n.props['data-graph'] === 'back').props.onClick()
  assert.equal(graphField(graph(), 'point').value, 'paging')
})

function graphWithQuestion() {
  const data = graphFixture()
  data.decks[0].questions[0] = sampleQuestion({ id: 'first', knowledgeIds: ['paging'], variant: { type: 'transfer' } })
  return data
}

test('graph opens a fresh scoped question, preserves the path on return and never marks a step complete', async () => {
  const { graph, page, click, memory, t } = mount({ initial: graphInitial, respond: graphWithQuestion })
  await settle()
  click('teacher.graph')
  const writes = memory.stats.writes
  action(graph(), t('graph.pin')).props.onClick()
  assert.equal(action(graph(), t('graph.practice')), undefined)
  graphButton(graph(), 'paging').props.onClick()
  await action(graph(), t('graph.practice')).props.onClick()
  const quiz = component(page(), 'QuizPage').props
  assert.equal(quiz.initialTarget.questionId, 'first')
  assert.ok(quiz.initialTarget.version)
  assert.equal(quiz.verificationTopic, 'paging')
  quiz.onBack()
  assert.deepEqual({ ...component(page(), 'GraphPage').props.resume }, { point: 'paging', destination: 'address' })
  await action(graph(), t('graph.lesson')).props.onClick()
  const tutorial = component(page(), 'TutorialPage').props
  assert.equal(tutorial.objective.title, 'Virtual memory')
  assert.equal(tutorial.objective.knowledgeId, 'paging')
  assert.equal(memory.stats.writes, writes)
})

test('a different catalogue, consumed question or late response cannot redirect the graph', async () => {
  for (const mode of ['catalogue', 'answered', 'moved']) {
    let finish
    let initial = true
    const { graph, click, memory, t, page } = mount({ initial: graphInitial, respond: () => {
      if (!initial) return new Promise(resolve => { finish = resolve })
      initial = false
      return graphWithQuestion()
    } })
    await settle()
    click('teacher.graph')
    graphButton(graph(), 'paging').props.onClick()
    const request = action(graph(), t('graph.practice')).props.onClick()
    const latest = graphWithQuestion()
    if (mode === 'catalogue') latest.decks[0].questions[0].prompt = 'Changed'
    if (mode === 'answered') memory.seed(PROGRESS, JSON.stringify({ v: 2, answers: { intro: { first: 0 } }, mistakes: {} }))
    if (mode === 'moved') graphButton(graph(), 'address').props.onClick()
    finish(latest)
    await request
    assert.ok(component(page(), 'GraphPage'))
    if (mode !== 'moved') assert.ok(textContent(graph()).includes(t('policy.stale')))
  }
})

test('a graph lesson can run temporarily alongside an active or finished tutorial without overwriting it', async () => {
  const api = loadClient()
  const now = Date.now() - 1000
  const first = api.callJson('startTutorial', {
    sessionId: 'tut-old', courseId: 'os', goal: 'Previous tutorial', topicKnowledgeIds: ['bits'], materialRefs: [],
  }, now)
  for (const type of [null, 'finish', 'cancel']) {
    const next = type ? api.callJson('advanceTutorial', first.session,
      { type, revision: first.session.revision }, now + 1) : first
    assert.equal(next.ok, true)
    const key = 'dsh-teacher:tutorial:v1'
    const saved = JSON.stringify({ schemaVersion: 1, sessions: [next.session],
      events: type ? [first.event, next.event] : [first.event] })
    const { graph, click, memory, t, tutorial, page } = mount({
      initial: { ...graphInitial, [key]: saved }, respond: graphFixture,
    })
    await settle()
    click('teacher.graph')
    graphButton(graph(), 'paging').props.onClick()
    await action(graph(), t('graph.lesson')).props.onClick()
    assert.ok(component(page(), 'TutorialPage'))
    tutorial()
    await settle()
    const view = tutorial()
    assert.ok(textContent(view).includes(t('graph.temporaryLesson')))
    const input = name => elements(view, 'input').find(node => node.props.name === name).props
    assert.equal(input('save').disabled, true)
    assert.equal(input('topic').defaultValue, 'paging')
    assert.equal(memory.peek(key), saved)
  }
})

test('a pinned graph refreshes due evidence at the next boundary and on focus, without refetching decks', async () => {
  let now = Date.now()
  const timers = []
  const focus = []
  const attempt = makeAttempt({ deckId: 'intro', questionId: 'old', knowledgeIds: ['paging'],
    submittedAt: now - 86400000 + 200 })
  const { graph, click, t, calls } = mount({
    memoize: true, respond: graphWithQuestion,
    initial: { ...graphInitial, [HISTORY_KEY]: JSON.stringify({ schemaVersion: 1, attempts: [attempt] }) },
    globals: {
      Date: class extends Date { static now() { return now } },
      setTimeout(fn, ms) { timers.push({ fn, ms }) },
      addEventListener(type, fn) { if (type === 'focus') focus.push(fn) },
    },
  })
  await settle()
  click('teacher.graph')
  graphButton(graph(), 'paging').props.onClick()
  action(graph(), t('graph.pin')).props.onClick()
  const due = () => textContent(graph()).includes(t('graph.reviewDue'))
  assert.equal(due(), false)
  assert.ok(timers.some(timer => timer.ms === 200))
  now += 200
  timers.find(timer => timer.ms === 200).fn()
  assert.equal(due(), true)
  now -= 200
  focus.forEach(refresh => refresh())
  assert.equal(due(), false)
  assert.ok(action(graph(), t('graph.unpin')))
  assert.equal(calls.length, 1)
})

function crossCourseFixture() {
  const data = graphFixture()
  data.courses.push({ id: 'csapp', title: 'CSAPP', deckIds: ['extra'], materials: [] })
  data.decks[1].knowledgeGraph = [{ id: 'binary', label: 'Binary encoding' },
    { id: 'bits', label: 'Bits' }]
  data.decks[0].knowledgeGraph[1].prerequisites.push('binary')
  data.unassigned = []
  return data
}

test('global graph attributes a prerequisite and shared ID, and opens the correct course without moving evidence', async () => {
  for (const language of ['zh', 'en']) {
    const { t, click, page, memory, world, explorer } = mount({ language, initial: graphInitial, respond: crossCourseFixture })
    await settle()
    const before = memory.stats.writes
    click('teacher.global')
    const bridges = elements(world(), 'button').filter(n => n.props['data-bridge'])
    assert.deepEqual(bridges.map(n => n.props['data-bridge']).sort(), ['prerequisite', 'shared'])
    const cross = bridges.find(n => n.props['data-bridge'] === 'prerequisite')
    assert.ok(textContent(cross).includes('CSAPP'))
    assert.ok(textContent(cross).includes('Operating systems'))
    cross.props.onClick()
    const tree = explorer()
    assert.equal(graphField(tree, 'point').value, 'binary')
    assert.deepEqual(elements(tree, 'button').filter(n => n.props['data-route'] === 'path').map(n => n.props['data-step']),
      ['binary', 'address'])
    assert.equal(component(tree, 'GraphEdit'), undefined)
    assert.equal(action(tree, t('graph.lesson')), undefined)
    const open = elements(tree, 'button').find(n => n.props['data-source'] === 'csapp')
    open.props.onClick()
    const course = component(page(), 'GraphPage').props
    assert.equal(course.course.id, 'csapp')
    assert.equal(course.resume.point, 'binary')
    assert.deepEqual(Array.from(course.decks, d => d.id), ['extra'])
    course.onBack()
    assert.equal(component(page(), 'GlobalGraphPage').props.resume.destination, 'address')
    assert.equal(memory.stats.writes, before)
  }
})

test('filtering courses and restoring a saved view never exposes removed courses or silently falls back to all', async () => {
  const { t, click, world, memory } = mount({ respond: crossCourseFixture })
  await settle()
  click('teacher.global')
  const field = name => [...elements(world(), 'input'), ...elements(world(), 'select')].find(n => n.props.name === name).props
  const toggle = id => elements(world(), 'input').find(n => n.props['data-course'] === id).props.onChange()
  toggle('os')
  assert.equal(component(world(), 'RelationExplorer').props.index.byId.has('paging'), false)
  field('viewName').onChange({ target: { value: 'Systems' } })
  await action(world(), t('global.save')).props.onClick()
  assert.equal(field('view').value, 'Systems')
  field('view').onChange({ target: { value: '' } })
  assert.equal(component(world(), 'RelationExplorer').props.index.byId.has('paging'), true)
  field('view').onChange({ target: { value: 'Systems' } })
  assert.equal(component(world(), 'RelationExplorer').props.index.byId.has('paging'), false)
  toggle('csapp')
  assert.equal(component(world(), 'RelationExplorer'), undefined)
  assert.equal(memory.peek(HISTORY_KEY), null)
  assert.equal(memory.peek(PROGRESS), null)
})

test('visiting another module within a source course retains the global return destination', async () => {
  const { click, page, world, explorer, t } = mount({ initial: graphInitial, respond: crossCourseFixture })
  await settle()
  click('teacher.global')
  elements(world(), 'button').find(n => n.props['data-bridge'] === 'prerequisite').props.onClick()
  elements(explorer(), 'button').find(n => n.props['data-source'] === 'csapp').props.onClick()
  click('teacher.notes')
  assert.equal(component(page(), 'NotesPage').props.course.id, 'csapp')
  component(page(), 'NotesPage').props.onBack()
  assert.equal(component(page(), 'GlobalGraphPage')?.props.resume.destination, 'address')
  assert.ok(textContent(world()).includes(t('teacher.global')))
})

test('whole-course roadmaps separate user topics from curated examples and resolve paths across sample courses', async () => {
  for (const language of ['zh', 'en']) {
    const { click, page, world, t, memory, roadmap, explorer } = mount({ language, initial: graphInitial, respond: crossCourseFixture })
    await settle()
    const before = memory.stats.writes
    click('teacher.roadmap')
    assert.ok(component(page(), 'GlobalGraphPage'))
    assert.ok(textContent(roadmap()).includes('Paging'))
    assert.equal(textContent(roadmap()).includes('os.tlb'), false)
    action(world(), t('global.samples')).props.onClick()
    const overview = roadmap()
    assert.ok(elements(overview, 'section').length >= 8)
    assert.ok(textContent(overview).includes('TLB'))
    assert.ok(!textContent(overview).includes('<b>Address</b>'))
    elements(overview, 'button').find(n => n.props['data-topic'] === 'os.tlb').props.onClick()
    const detail = explorer()
    assert.equal(graphField(detail, 'point').value, 'os.tlb')
    assert.ok(elements(detail, 'button').some(n => n.props['data-step'] === 'csapp.bits'))
    elements(detail, 'button').find(n => n.props['data-step'] === 'csapp.bits').props.onClick()
    const root = explorer()
    elements(root, 'button').find(n => n.props['data-source'] === 'csapp').props.onClick()
    assert.ok(component(world(), 'CourseRoadmap'))
    assert.equal(component(world(), 'CourseRoadmap').props.course.id, 'csapp')
    action(world(), t('global.mine')).props.onClick()
    assert.ok(textContent(roadmap()).includes('Paging'))
    assert.equal(memory.stats.writes, before)
  }
})

test('switching between outline and connections keeps the last node and respects clearing the goal', async () => {
  const { click, world, explorer, t } = mount({ initial: graphInitial, respond: crossCourseFixture })
  await settle()
  click('teacher.global')
  elements(world(), 'button').find(n => n.props['data-bridge'] === 'prerequisite').props.onClick()
  graphButton(explorer(), 'address').props.onClick()
  action(explorer(), t('graph.unpin')).props.onClick()
  action(world(), t('teacher.roadmap')).props.onClick()
  assert.equal(component(world(), 'CourseRoadmap').props.highlight, 'address')
  action(world(), t('global.linksTab')).props.onClick()
  const resume = component(world(), 'RelationExplorer').props.resume
  assert.equal(resume.point, 'address')
  assert.equal(resume.destination, null)
})
