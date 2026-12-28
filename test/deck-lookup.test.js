import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { apply } from '../index.js'
import { tempDirs, stubContext } from './helpers.mjs'
import { sampleDeck } from './learning-helpers.mjs'

function setup(t) {
  const dirs = tempDirs()
  t.after(dirs.cleanup)
  const { ctx, tools } = stubContext()
  apply(ctx, { userDir: dirs.userDir })
  return { dir: dirs.userDir, list: tools.find(tool => tool.name === 'quiz_list_decks') }
}

test('exact ID preflight has bounded output and leaves the full deck browser compatible', async t => {
  const { list, dir } = setup(t)
  assert.equal(list.parameters.properties.id.type, 'string')
  assert.equal((await list.execute({ id: 'first' })).occupied, false)
  mkdirSync(dir, { recursive: true })
  for (let i = 0; i < 100; i++) {
    const deck = sampleDeck({ id: 'deck-' + i, title: 'PRIVATE_TITLE_' + i })
    writeFileSync(join(dir, deck.id + '.json'), JSON.stringify(deck))
  }
  for (const id of ['deck-49', 'deck-499']) {
    const result = await list.execute({ id })
    assert.equal(result.ok, true)
    assert.equal(result.occupied, id === 'deck-49')
    const [{ text }] = list.output.render({ id }, result)
    assert.equal(text, result.message)
    assert.ok(text.length < 90)
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE_TITLE|questions|prompt|\.json/)
  }
  assert.equal((await list.execute()).decks.length, 100)
  assert.deepEqual(await list.execute({}), await list.execute())
})

test('an unreadable or malformed deck is occupied and lookup never treats an invalid ID as a request for all decks', async t => {
  const { list, dir } = setup(t)
  mkdirSync(join(dir, 'blocked.json'), { recursive: true })
  writeFileSync(join(dir, 'bad.json'), 'private content')
  for (const id of ['bad', 'blocked']) assert.equal((await list.execute({ id })).occupied, true)
  assert.equal(readFileSync(join(dir, 'bad.json'), 'utf8'), 'private content')
  for (const id of [null, '', [], {}, 'x/y', '../unsafe', 'a'.repeat(65), 'Untrimmed ']) {
    const result = await list.execute({ id })
    assert.equal(result.ok, false)
    assert.equal(result.occupied, undefined)
    assert.equal(result.decks, undefined)
  }
})

test('malformed calls fail closed and a damaged library never looks empty', async t => {
  const { list, dir } = setup(t)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'bad.json'), 'private content')
  for (const args of [null, 'a', false, [], { ID: 'a' }, { deckId: 'a' }, { id: 'a', title: 'unexpected' }]) {
    const result = await list.execute(args)
    assert.equal(result.ok, false)
    assert.equal(result.decks, undefined)
  }
  assert.match((await list.execute()).message, /未通过校验/)
})
