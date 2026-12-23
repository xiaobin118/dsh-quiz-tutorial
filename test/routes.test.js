/**
 * Route contract (audit C1): both web routes pass DSH's connection trust fence
 * before doing any work, reject an empty/missing Host, require POST for delete,
 * require `application/json`, and answer with one error shape
 * `{ ok: false, code, message }`.
 *
 * The handlers are driven directly with stub req/res and a stub connection, so
 * this runs with no DSH server, no browser and no network.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { apply, __internal } from '../index.js'
import { makeReq, makeRes, stubContext, tempDirs } from './helpers.mjs'

const { createDeckRoutes, saveDeckFile } = __internal

function routesFor({ connection, dirs }) {
  return createDeckRoutes({ connection, store: { userDir: dirs.userDir } })
}

function sampleDeck(id) {
  return {
    version: 1,
    id,
    title: '示例',
    subject: '测试',
    description: '',
    notes: [],
    questions: [{
      id: 'q1', topic: 't', level: '基础', prompt: 'p', inputs: [], conditions: '',
      options: [{ kind: 'matrix', matrix: [[1]] }, { kind: 'matrix', matrix: [[2]] }],
      answer: 0, formula: '', steps: [{ title: 's', body: 'b' }], pitfall: '',
    }],
  }
}

test('a missing or empty Host is refused before anything else', async () => {
  const dirs = tempDirs()
  try {
    const routes = routesFor({ connection: { requestRejection: () => undefined }, dirs })
    for (const headers of [{}, { host: '' }, { host: '   ' }]) {
      const res = makeRes()
      routes.getDecks(makeReq({ headers }), res)
      assert.equal(res.status, 403)
      assert.equal(res.json().code, 'forbidden')
    }
  } finally {
    dirs.cleanup()
  }
})

test('the connection fence rejection status is propagated on both routes', async () => {
  const dirs = tempDirs()
  try {
    for (const rejection of [401, 403]) {
      const routes = routesFor({ connection: { requestRejection: () => rejection }, dirs })
      const get = makeRes()
      routes.getDecks(makeReq({ headers: { host: '127.0.0.1:3080' } }), get)
      assert.equal(get.status, rejection)

      const post = makeRes()
      await routes.deleteDeck(makeReq({
        method: 'POST',
        headers: { host: '127.0.0.1:3080', 'content-type': 'application/json' },
        body: JSON.stringify({ id: 'anything' }),
      }), post)
      assert.equal(post.status, rejection)
    }
  } finally {
    dirs.cleanup()
  }
})

test('a rejected request never reads the body nor deletes anything', async () => {
  const dirs = tempDirs()
  try {
    saveDeckFile(sampleDeck('keep'), dirs.userDir)
    let bodyRead = false
    const routes = routesFor({ connection: { requestRejection: () => 403 }, dirs })
    const req = {
      method: 'POST',
      headers: { host: '127.0.0.1:3080', 'content-type': 'application/json' },
      async *[Symbol.asyncIterator]() {
        bodyRead = true
        yield Buffer.from(JSON.stringify({ id: 'keep' }))
      },
    }
    const res = makeRes()
    await routes.deleteDeck(req, res)
    assert.equal(res.status, 403)
    assert.equal(bodyRead, false, 'the trust fence runs before the body is touched')

    const listed = __internal.loadDecks({ userDir: dirs.userDir })
    assert.deepEqual(listed.decks.map((deck) => deck.id), ['keep'])
  } finally {
    dirs.cleanup()
  }
})

test('a missing connection service fails closed with 503', async () => {
  const dirs = tempDirs()
  try {
    const routes = routesFor({ connection: undefined, dirs })
    const res = makeRes()
    routes.getDecks(makeReq({ headers: { host: '127.0.0.1:3080' } }), res)
    assert.equal(res.status, 503)
    assert.equal(res.json().code, 'unavailable')
  } finally {
    dirs.cleanup()
  }
})

// DSH >= 0.2.2-rc.2 admits HTTP requests before calling a required route and
// passes the admitted Peer as the third argument. Do not invoke admit again.
const modernConnection = { admit() { throw new Error('host already admitted request') } }
const ownerPeer = () => ({ principal: { kind: 'owner' }, signal: new AbortController().signal })

test('new DSH required routes list and delete decks for an admitted owner', async () => {
  const dirs = tempDirs()
  try {
    saveDeckFile(sampleDeck('modern'), dirs.userDir)
    const stub = stubContext({ connection: modernConnection })
    apply(stub.ctx, { userDir: dirs.userDir })
    const [get, del] = stub.routes
    const peer = ownerPeer()
    const headers = { host: 'localhost', 'content-type': 'application/json' }
    const listed = makeRes()
    await get.handler(makeReq({ headers }), listed, peer)
    assert.equal(listed.status, 200)
    assert.deepEqual(listed.json().decks.map(deck => deck.id), ['modern'])
    const removed = makeRes()
    await del.handler(makeReq({ method: 'POST', headers, body: JSON.stringify({ id: 'modern' }) }), removed, peer)
    assert.equal(removed.status, 200)
    assert.deepEqual(__internal.loadDecks({ userDir: dirs.userDir }).decks, [])
  } finally {
    dirs.cleanup()
  }
})

test('deck routes explicitly require host authentication', () => {
  const dirs = tempDirs()
  try {
    const stub = stubContext({ connection: modernConnection })
    apply(stub.ctx, { userDir: dirs.userDir })
    assert.deepEqual(stub.routes.slice(0, 2).map(route => route.auth), ['required', 'required'])
  } finally {
    dirs.cleanup()
  }
})

test('new DSH refuses absent, revoked, or non-owner peers before reading or deleting a deck', async () => {
  const dirs = tempDirs()
  try {
    saveDeckFile(sampleDeck('keep'), dirs.userDir)
    const routes = routesFor({ connection: modernConnection, dirs })
    const revoked = new AbortController()
    revoked.abort()
    const cases = [
      [undefined, 401],
      [{ principal: { kind: 'owner' }, signal: revoked.signal }, 401],
      [{ principal: { kind: 'external' }, signal: new AbortController().signal }, 403],
      [{ principal: { kind: 'owner' } }, 401],
    ]
    for (const [peer, status] of cases) {
      let bodyRead = false
      const get = makeRes()
      routes.getDecks(makeReq({ headers: { host: 'localhost' } }), get, peer)
      assert.equal(get.status, status)
      const req = {
        method: 'POST',
        headers: { host: 'localhost', 'content-type': 'application/json' },
        async *[Symbol.asyncIterator]() {
          bodyRead = true
          yield Buffer.from(JSON.stringify({ id: 'keep' }))
        },
      }
      const post = makeRes()
      await routes.deleteDeck(req, post, peer)
      assert.equal(post.status, status)
      assert.equal(bodyRead, false)
      assert.deepEqual(__internal.loadDecks({ userDir: dirs.userDir }).decks.map(deck => deck.id), ['keep'])
    }
  } finally {
    dirs.cleanup()
  }
})

test('unknown connection shapes remain fail-closed even with an owner peer', () => {
  const dirs = tempDirs()
  try {
    const routes = routesFor({ connection: {}, dirs })
    const res = makeRes()
    routes.getDecks(makeReq({ headers: { host: 'localhost' } }), res, ownerPeer())
    assert.equal(res.status, 503)
  } finally {
    dirs.cleanup()
  }
})

test('new DSH refuses missing Host even with an admitted owner', () => {
  const dirs = tempDirs()
  try {
    const routes = routesFor({ connection: modernConnection, dirs })
    const res = makeRes()
    routes.getDecks(makeReq(), res, ownerPeer())
    assert.equal(res.status, 403)
  } finally {
    dirs.cleanup()
  }
})

test('methods and media types are enforced after the fence', async () => {
  const dirs = tempDirs()
  try {
    const routes = routesFor({ connection: { requestRejection: () => undefined }, dirs })
    const wrongMethod = makeRes()
    routes.getDecks(makeReq({ method: 'POST', headers: { host: 'localhost' } }), wrongMethod)
    assert.equal(wrongMethod.status, 405)
    assert.equal(wrongMethod.headers.allow, 'GET')

    for (const contentType of [undefined, 'text/plain', 'application/x-www-form-urlencoded']) {
      const headers = { host: 'localhost' }
      if (contentType !== undefined) headers['content-type'] = contentType
      const res = makeRes()
      await routes.deleteDeck(makeReq({ method: 'POST', headers }), res)
      assert.equal(res.status, 415, `content-type ${contentType} must be refused`)
      assert.equal(res.json().code, 'unsupported-media-type')
    }
  } finally {
    dirs.cleanup()
  }
})

test('GET lists decks with a single success shape', () => {
  const dirs = tempDirs()
  try {
    saveDeckFile(sampleDeck('listed'), dirs.userDir)
    const routes = routesFor({ connection: { requestRejection: () => undefined }, dirs })
    const res = makeRes()
    routes.getDecks(makeReq({ headers: { host: 'localhost' } }), res)
    assert.equal(res.status, 200)
    const payload = res.json()
    assert.equal(payload.ok, true)
    assert.deepEqual(payload.decks.map((deck) => deck.id), ['listed'])
    assert.deepEqual(payload.errors, [])
  } finally {
    dirs.cleanup()
  }
})

test('delete: success, invalid id and missing deck answer with the documented shape', async () => {
  const dirs = tempDirs()
  try {
    saveDeckFile(sampleDeck('gone'), dirs.userDir)
    const routes = routesFor({ connection: { requestRejection: () => undefined }, dirs })
    const headers = { host: 'localhost', 'content-type': 'application/json' }

    const ok = makeRes()
    await routes.deleteDeck(makeReq({ method: 'POST', headers, body: JSON.stringify({ id: 'gone' }) }), ok)
    assert.equal(ok.status, 200)
    assert.equal(ok.json().ok, true)
    assert.match(ok.json().message, /已删除/)

    const missing = makeRes()
    await routes.deleteDeck(makeReq({ method: 'POST', headers, body: JSON.stringify({ id: 'gone' }) }), missing)
    assert.equal(missing.status, 404)
    assert.equal(missing.json().code, 'not-found')
    assert.ok(missing.json().message.length > 0)

    const bad = makeRes()
    await routes.deleteDeck(makeReq({ method: 'POST', headers, body: JSON.stringify({ id: '../evil' }) }), bad)
    assert.equal(bad.status, 400)
    assert.equal(bad.json().code, 'invalid-id')

    const invalidJson = makeRes()
    await routes.deleteDeck(makeReq({ method: 'POST', headers, body: '{oops' }), invalidJson)
    assert.equal(invalidJson.status, 400)
    assert.equal(invalidJson.json().code, 'invalid-body')
  } finally {
    dirs.cleanup()
  }
})

test('the mermaid runtime route serves one local file and rejects other methods', () => {
  const dirs = tempDirs()
  try {
    const file = join(dirs.root, 'mermaid.min.js')
    writeFileSync(file, 'window.mermaid={render(){}}', 'utf8')
    const { handler } = __internal.createMermaidRoute({ file })

    const ok = makeRes()
    handler(makeReq({ method: 'GET', headers: { host: 'localhost' } }), ok)
    assert.equal(ok.status, 200)
    assert.match(ok.headers['content-type'], /^text\/javascript/)
    assert.equal(Buffer.from(ok.body).toString('utf8'), 'window.mermaid={render(){}}')

    const head = makeRes()
    handler(makeReq({ method: 'HEAD', headers: { host: 'localhost' } }), head)
    assert.equal(head.status, 200)
    assert.equal(head.body, '')

    const post = makeRes()
    handler(makeReq({ method: 'POST', headers: { host: 'localhost' } }), post)
    assert.equal(post.status, 405)
    assert.equal(post.headers.allow, 'GET, HEAD')

    const missing = makeRes()
    __internal.createMermaidRoute({ file: join(dirs.root, 'missing.js') }).handler(
      makeReq({ method: 'GET', headers: { host: 'localhost' } }),
      missing,
    )
    assert.equal(missing.status, 404)
  } finally {
    dirs.cleanup()
  }
})

test('apply() wires both routes, three tools and the skill through the fence', async () => {
  const dirs = tempDirs()
  try {
    const stub = stubContext()
    apply(stub.ctx, { userDir: dirs.userDir })

    assert.deepEqual(stub.routes.map((route) => route.path), ['/dsh-quiz/decks', '/dsh-quiz/decks/delete', '/dsh-quiz/mermaid.min.js'])
    assert.deepEqual(stub.tools.map((tool) => tool.name), ['quiz_list_decks', 'quiz_save_deck', 'quiz_delete_deck'])
    assert.deepEqual(stub.skills.map((skill) => skill.name), ['dsh-quiz'])
    assert.match(stub.skills[0].content, /出题/)

    const list = await stub.tools[0].execute()
    assert.equal(list.ok, true)
    assert.deepEqual(list.decks, [])

    const saved = await stub.tools[1].execute({ deck: JSON.stringify(sampleDeck('via-tool')) })
    assert.equal(saved.ok, true, saved.message)
    assert.equal(saved.bytes > 0, true)
    assert.deepEqual(readdirOf(dirs.userDir), ['via-tool.json'])

    const removed = await stub.tools[2].execute({ id: 'via-tool' })
    assert.equal(removed.ok, true)

    // The registered handlers use the same store as the tools.
    const res = makeRes()
    await stub.routes[0].handler(makeReq({ headers: { host: 'localhost' } }), res)
    assert.equal(res.status, 200)
  } finally {
    dirs.cleanup()
  }
})

test('tool failures carry a stable code, matching the documented shape', async () => {
  const dirs = tempDirs()
  try {
    const stub = stubContext()
    apply(stub.ctx, { userDir: dirs.userDir })
    const save = stub.tools[1]
    const remove = stub.tools[2]

    const empty = await save.execute({ deck: '  ' })
    assert.deepEqual([empty.ok, empty.code], [false, 'invalid-argument'])

    const badJson = await save.execute({ deck: '{nope' })
    assert.deepEqual([badJson.ok, badJson.code], [false, 'invalid-json'])

    const invalid = await save.execute({ deck: JSON.stringify({ id: 'Bad Id' }) })
    assert.deepEqual([invalid.ok, invalid.code], [false, 'invalid-deck'])
    assert.ok(Array.isArray(invalid.errors) && invalid.errors.length > 0)

    const overlong = sampleDeck('coded')
    overlong.questions[0].prompt = 'x'.repeat(4001)
    const tooLong = await save.execute({ deck: JSON.stringify(overlong) })
    assert.deepEqual([tooLong.ok, tooLong.code], [false, 'invalid-deck'])

    const missing = await remove.execute({ id: 'nope' })
    assert.deepEqual([missing.ok, missing.code], [false, 'not-found'])
    const invalidId = await remove.execute({ id: '../x' })
    assert.deepEqual([invalidId.ok, invalidId.code], [false, 'invalid-id'])
  } finally {
    dirs.cleanup()
  }
})

test('save -> refresh sees the deck; an id collision updates instead of duplicating', async () => {
  const dirs = tempDirs()
  try {
    const stub = stubContext()
    apply(stub.ctx, { userDir: dirs.userDir })
    const list = stub.tools[0]
    const save = stub.tools[1]
    const get = async () => {
      const res = makeRes()
      await stub.routes[0].handler(makeReq({ headers: { host: 'localhost' } }), res)
      assert.equal(res.status, 200)
      return res.json()
    }

    // The reported bug: the agent saved a deck but a refresh did not show it.
    assert.deepEqual((await get()).decks, [])
    const first = await save.execute({ deck: JSON.stringify({ ...sampleDeck('fresh'), title: '第一版' }) })
    assert.equal(first.ok, true, first.message)
    const afterSave = await get()
    assert.deepEqual(afterSave.decks.map((deck) => deck.id), ['fresh'])
    assert.equal(afterSave.decks[0].title, '第一版')
    assert.equal(afterSave.decks[0].source, 'user')
    assert.deepEqual(afterSave.errors, [])

    // An id collision is an overwrite: same count, new content.
    const second = await save.execute({ deck: JSON.stringify({ ...sampleDeck('fresh'), title: '第二版' }) })
    assert.equal(second.ok, true, second.message)
    const afterOverwrite = await get()
    assert.equal(afterOverwrite.decks.length, 1)
    assert.equal(afterOverwrite.decks[0].title, '第二版')

    // The tool's list view agrees with the route.
    const listed = await list.execute()
    assert.deepEqual(listed.decks.map((deck) => deck.title), ['第二版'])
  } finally {
    dirs.cleanup()
  }
})

test('apply() surfaces the size contract as a failed save, not a success', async () => {
  const dirs = tempDirs()
  try {
    const stub = stubContext()
    apply(stub.ctx, { userDir: dirs.userDir })
    const deck = sampleDeck('huge-via-tool')
    deck.questions = Array.from({ length: 40 }, (_, qi) => ({
      ...sampleDeck('x').questions[0],
      id: `q${qi + 1}`,
      prompt: '题'.repeat(4000),
      steps: [{ title: '步骤', body: '步'.repeat(4000) }],
    }))
    const result = await stub.tools[1].execute({ deck: JSON.stringify(deck) })
    assert.equal(result.ok, false)
    assert.equal(result.code, 'deck-too-large')
    assert.equal(result.limit, __internal.MAX_DECK_BYTES)
    assert.ok(result.bytes > __internal.MAX_DECK_BYTES)
    assert.match(result.message, /512 KiB/)
    assert.deepEqual(readdirOf(dirs.userDir), [])
  } finally {
    dirs.cleanup()
  }
})

function readdirOf(path) {
  try {
    return __internal.loadDecks({ userDir: path })
      .decks.map((deck) => deck.fileName)
  } catch {
    return []
  }
}
