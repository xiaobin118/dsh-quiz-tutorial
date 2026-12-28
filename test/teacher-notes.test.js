import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// Isolate each render's hooks from the DSH shell. Neither storage nor a
// network API is provided. The only available bridge is the citation stub.
const source = ['teacher-notes-locale', 'teacher-notes', 'teacher-lab'].map(file =>
  readFileSync(new URL('../client/src/' + file + '.js', import.meta.url), 'utf8')).join('\n')
function harness(teacherRequest, writeText) {
  const cells = []
  let i = 0
  function useState(value) {
    const index = i++
    if (!(index in cells)) cells[index] = value
    return [cells[index], next => { cells[index] = next }]
  }
  const context = {
    h: (type, props, ...children) => ({ type, props: props || {}, children: children.flat() }),
    React: { Fragment: 'fragment' }, Notes: 'Notes', teacherRequest,
    useState, useRef: value => useState({ current: value })[0], useEffect() {},
    navigator: { clipboard: { writeText } },
  }
  const api = vm.runInNewContext(source + '\n;({teacherNotesZh,teacherNotesEn,CitationReader,NotesPage,PageReplacementLab,pageTrace,parsePageSequence})', context)
  const t = (key, vars = {}) => api.teacherNotesEn[key].replace(/\{(\w+)\}/g, (_, name) => vars[name])
  const render = (component, props = {}) => {
    i = 0
    return api[component]({ t, ...props })
  }
  return { ...api, render }
}

function all(node, type) {
  if (!node?.children) return []
  return [...(node.type === type ? [node] : []), ...node.children.flatMap(child => all(child, type))]
}
const materials = [{ id: 'm1', label: 'Source 1', lineCount: 2 }, { id: 'm2', label: 'Source 2' }]
const reader = api => () => api.render('CitationReader', { courseId: 'os', materials })
const submit = render => all(render(), 'form')[0].props.onSubmit({ preventDefault() {} })
const sample = { startLine: 1, endLine: 2, totalLines: 2, text: '<img src=x>\nSECRET', stale: true, sha256: 'a'.repeat(64) }

test('citation reads only IDs and lines, renders inert text, and never exports the excerpt without opt-in', async () => {
  const sent = []
  const api = harness(async (action, input) => {
    assert.equal(action, 'citation')
    assert.deepEqual({ ...input }, { courseId: 'os', materialId: 'm1', startLine: 1, endLine: 2 })
    return sample
  }, async text => sent.push(text))
  const render = reader(api)
  await submit(render)
  assert.ok(JSON.stringify(render()).includes(api.teacherNotesEn['source.stale']))
  assert.equal(all(render(), 'img').length, 0)
  assert.ok(JSON.stringify(all(render(), 'pre')).includes('<img src=x>'))
  await all(render(), 'button')[1].props.onClick()
  assert.doesNotMatch(sent[0], /SECRET|<img/)
  assert.match(sent[0], /"startLine": 1/)
  assert.match(sent[0], /"endLine": 2/)
  all(render(), 'input')[2].props.onChange({ target: { checked: true } })
  await all(render(), 'button')[1].props.onClick()
  assert.doesNotMatch(sent[1], /<img/)
  const json = sent[1].split('\n').slice(3, -1).join('\n')
  assert.equal(JSON.parse(json).text, sample.text)
  assert.equal(JSON.parse(json).stale, true)
})

test('a slow response cannot replace a new material, and changing the range revokes copy previews', async () => {
  let finish
  const api = harness((action, input) => input.materialId === 'm1'
    ? new Promise(resolve => { finish = resolve })
    : { ...sample, text: 'NEW', endLine: 1, stale: false })
  const render = reader(api)
  const first = submit(render)
  all(render(), 'select')[0].props.onChange({ target: { value: 'm2' } })
  await submit(render)
  finish(sample)
  await first
  assert.match(JSON.stringify(render()), /NEW/)
  assert.doesNotMatch(JSON.stringify(render()), /SECRET/)
  await all(render(), 'button')[1].props.onClick()
  assert.equal(all(render(), 'pre').length, 2)
  all(render(), 'input')[1].props.onChange({ target: { value: '2' } })
  assert.equal(all(render(), 'pre').length, 0)
})

test('invalid ranges stay local and unavailable materials never echo host paths', async () => {
  let reads = 0
  const api = harness(() => { reads++; throw new Error('/private/source.md') })
  const render = reader(api)
  for (const value of ['0', '-1', '1.5', '201']) {
    all(render(), 'input')[1].props.onChange({ target: { value } })
    await submit(render)
    assert.ok(JSON.stringify(render()).includes(api.teacherNotesEn['source.range']))
  }
  assert.equal(reads, 0)
  all(render(), 'input')[1].props.onChange({ target: { value: '200' } })
  await submit(render)
  assert.equal(reads, 1)
  assert.ok(JSON.stringify(render()).includes(api.teacherNotesEn['source.error']))
  assert.doesNotMatch(JSON.stringify(render()), /private/)
})

test('course deck cards reuse the Markdown notes renderer and both languages have matching keys', () => {
  const api = harness()
  assert.deepEqual(Object.keys(api.teacherNotesZh).sort(), Object.keys(api.teacherNotesEn).sort())
  const notes = [{ title: 'OS', body: '**FIFO**' }]
  const tree = api.render('NotesPage', { course: { materials: [] }, decks: [{ id: 'one', notes }] })
  assert.equal(all(tree, 'Notes')[0].props.notes, notes)
  assert.ok(JSON.stringify(tree).includes(api.teacherNotesEn['source.empty']))
})

function anchoredReader(api, citation, listed = materials) {
  const notes = [{ title: 'Unlinked', body: 'Legacy' }, { title: 'Page faults', body: 'FIFO', citation }]
  const page = api.render('NotesPage', { course: { id: 'os', materials: listed }, decks: [{ id: 'one', notes }] })
  const [legacy, linked] = all(page, 'article')
  assert.equal(all(legacy, api.CitationReader).length, 0)
  assert.equal(all(linked, 'Notes')[0].props.notes[0].title, 'Page faults')
  const props = all(linked, api.CitationReader)[0].props
  return () => api.render('CitationReader', props)
}

const activate = render => all(render(), 'button')[0].props.onClick({ preventDefault() {} })
const reference = { materialId: 'm2', startLine: 4, endLine: 5 }
const excerpt = { ...sample, startLine: 4, endLine: 5, totalLines: 9, stale: false }

test('each linked card opens its exact course material on demand, displays plain lines and checks both fingerprints', async () => {
  for (const [sourceStale, sha256, stale] of [
    [false, undefined, false], [false, sample.sha256.toUpperCase(), false],
    [true, sample.sha256, true], [false, 'b'.repeat(64), true],
  ]) {
    const calls = []
    const api = harness(async (action, input) => {
      calls.push([action, { ...input }])
      return { ...excerpt, stale: sourceStale }
    })
    const render = anchoredReader(api, { ...reference, sha256 })
    assert.match(all(render(), 'button')[0].props['aria-label'], /Page faults/)
    assert.match(JSON.stringify(render()), /Source 2 · Lines 4–5/)
    assert.equal(calls.length, 0)
    await activate(render)
    assert.deepEqual(calls, [['citation', { courseId: 'os', ...reference }]])
    assert.equal(JSON.stringify(render()).includes(api.teacherNotesEn['source.stale']), stale)
    assert.match(JSON.stringify(render()), /Lines 4–5 of 9/)
    assert.equal(all(render(), 'img').length, 0)
    assert.equal(all(render(), 'bdi')[0].children[0], '<img src=x>')
    await activate(render)
    assert.equal(all(render(), 'pre').length, 0)
  }
})

test('missing, inaccessible and closed card references never retain a previous excerpt', async () => {
  let calls = 0
  const missing = harness(async () => { calls++; return excerpt })
  const absent = anchoredReader(missing, reference, [])
  await activate(absent)
  assert.equal(calls, 0)
  assert.ok(JSON.stringify(absent()).includes(missing.teacherNotesEn['source.error']))
  let finish
  const api = harness(async () => {
    if (++calls === 1) return new Promise(resolve => { finish = resolve })
    throw new Error('private-file-path')
  })
  const render = anchoredReader(api, reference)
  const pending = activate(render)
  await activate(render)
  finish(excerpt)
  await pending
  assert.equal(all(render(), 'pre').length, 0)
  await activate(render)
  assert.ok(JSON.stringify(render()).includes(api.teacherNotesEn['source.error']))
  assert.doesNotMatch(JSON.stringify(render()), /private-file-path|SECRET/)
})

test('FIFO and LRU choose different victims after a hit, handle page zero, and reproduce the FIFO anomaly', () => {
  const { pageTrace, parsePageSequence } = harness()
  const seq = parsePageSequence('0，1, 2 0 3')
  assert.equal(pageTrace(seq, 3, 'FIFO')[5].evicted, 0)
  assert.equal(pageTrace(seq, 3, 'LRU')[5].evicted, 1)
  const standard = parsePageSequence('1 2 3 4 1 2 5 1 2 3 4 5')
  assert.equal(pageTrace(standard, 3, 'FIFO').at(-1).faults, 9)
  assert.equal(pageTrace(standard, 4, 'FIFO').at(-1).faults, 10)
  assert.equal(pageTrace(standard, 3, 'LRU').at(-1).faults, 10)
  assert.equal(pageTrace(standard, 4, 'LRU').at(-1).faults, 8)
  for (const text of ['', '1 -1', '1.5', '100', 'alert(0)', '1 '.repeat(33)]) assert.equal(parsePageSequence(text), null)
})

test('lab requires a prediction, steps and finishes, and resets when frame count changes', () => {
  const api = harness()
  const render = () => api.render('PageReplacementLab')
  assert.equal(all(render(), 'button')[0].props.disabled, true)
  all(render(), 'input')[1].props.onChange()
  all(render(), 'button')[0].props.onClick()
  assert.match(JSON.stringify(render()), /Access 1 of 13/)
  all(render(), 'button')[1].props.onClick()
  assert.match(JSON.stringify(render()), /FIFO had/)
  all(render(), 'select')[0].props.onChange({ target: { value: '4' } })
  assert.match(JSON.stringify(render()), /Access 0 of 13/)
  assert.equal(all(render(), 'button')[0].props.disabled, true)
})
