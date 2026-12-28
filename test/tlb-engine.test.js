import test from 'node:test'
import assert from 'node:assert/strict'
import { loadClient } from './learning-helpers.mjs'

const { call, callJson, memory } = loadClient()
const trace = (...args) => callJson('tlbTrace', ...args)
const parse = text => callJson('parseTlbAddresses', text)
const table = Object.freeze([15, 0, null, 7, 15, ...Array(10).fill(null), 2])

test('TLB addresses are bounded decimal byte values, never expressions or empty fields', () => {
  assert.deepEqual(parse(' 0, 15，16\t255 \n 002 '), [0, 15, 16, 255, 2])
  assert.deepEqual(parse(Array(24).fill('7').join(',')), Array(24).fill(7))
  for (const invalid of [undefined, null, 0, [], {}, '', '  ', '-1', '+2', '1.5', '0xff', '2e2',
    '256', '0000', ',1', '1, ,2', '1,', '1，,2', '0;1', '1 2x', '2+2', '0 '.repeat(25)]) {
    assert.equal(parse(invalid), null)
  }
})

test('invalid traces are rejected in full, including holes and unused bad page entries', () => {
  for (const invalid of [undefined, null, {}, '1', [], Array(1), [0, -1], [256], [null],
    [1, '2'], [1.2], [Infinity], [NaN], Array(25).fill(0)]) {
    assert.equal(trace(invalid, 1, table), null)
  }
  for (const invalid of [undefined, null, 0, 5, 1.5, '1', true, Infinity, NaN]) {
    assert.equal(trace([0], invalid, table), null)
  }
  for (const invalid of [undefined, null, {}, 'a'.repeat(16), table.slice(1), [...table, null],
    Array(16), ...[undefined, '2', -1, 16, 2.5, false, NaN].map(pfn => [...table.slice(1), pfn])]) {
    assert.equal(trace([0], 1, invalid), null)
  }
})

test('translation preserves offsets, admits frame zero and tags aliases by VPN', () => {
  const rows = trace([0, 15, 16, 31, 255, 64], 4, table)
  assert.deepEqual(rows.map(({ vpn, offset, pfn, physical, action }) =>
    [vpn, offset, pfn, physical, action]), [
    [0, 0, 15, 240, 'miss'], [0, 15, 15, 255, 'hit'],
    [1, 0, 0, 0, 'miss'], [1, 15, 0, 15, 'hit'],
    [15, 15, 2, 47, 'miss'], [4, 0, 15, 240, 'miss'],
  ])
  assert.equal(trace([0, 16], 1, table)[1].evicted, 0)
})

test('a hit promotes a VPN, whereas a nonresident page never changes or evicts a mapping', () => {
  const rows = trace([1, 16, 2, 32, 48, 33], 2, table)
  assert.deepEqual(rows.map(step => step.tlb.map(entry => entry.vpn)), [
    [0], [0, 1], [1, 0], [1, 0], [0, 3], [0, 3],
  ])
  assert.deepEqual(rows[3], {
    address: 32, vpn: 2, offset: 0, pfn: null, physical: null, action: 'fault', evicted: null,
    tlb: [{ vpn: 1, pfn: 0 }, { vpn: 0, pfn: 15 }],
  })
  assert.equal(rows[4].evicted, 1)
  assert.deepEqual(trace([32, 33], 1, table).map(step => step.tlb), [[], []])
})

test('a stopped trace can replay every prefix without sharing snapshots or writing history', () => {
  const addresses = Object.freeze([1, 2, 16, 32, 48, 64, 0])
  const before = { ...memory.stats }
  const rows = call('tlbTrace', addresses, 2, table)
  for (let count = 1; count <= rows.length; count++) {
    assert.deepEqual(trace(addresses.slice(0, count), 2, table), structuredClone(rows.slice(0, count)))
  }
  assert.notEqual(rows[0].tlb, rows[1].tlb)
  assert.notEqual(rows[0].tlb[0], rows[1].tlb[0])
  assert.deepEqual(memory.stats, before)
})

// Independent reference: insertion order represents recency, removing and
// reinserting hits. Use integer bit fields instead of quotient/remainder.
function reference(addresses, capacity, table) {
  const cache = new Map()
  return addresses.map(address => {
    const vpn = address >> 4
    const offset = address & 15
    const pfn = table[vpn]
    const action = pfn === null ? 'fault' : cache.has(vpn) ? 'hit' : 'miss'
    let evicted = null
    if (pfn !== null) {
      cache.delete(vpn)
      cache.set(vpn, pfn)
      if (cache.size > capacity) {
        evicted = cache.keys().next().value
        cache.delete(evicted)
      }
    }
    return { address, vpn, offset, pfn, physical: pfn === null ? null : (pfn << 4) | offset,
      action, evicted, tlb: Array.from(cache, ([vpn, pfn]) => ({ vpn, pfn })) }
  })
}

test('seeded traces match an independent reference at all four capacities', () => {
  let seed = 271828
  function draw(limit) {
    seed = (1664525 * seed + 1013904223) >>> 0
    return Math.floor(seed * limit / 2 ** 32)
  }
  for (let i = 0; i < 128; i++) {
    const pages = Array.from({ length: 16 }, () => draw(4) ? draw(16) : null)
    const addresses = Array.from({ length: 1 + draw(24) }, () => draw(256))
    for (let capacity = 1; capacity <= 4; capacity++) {
      assert.deepEqual(trace(addresses, capacity, pages), reference(addresses, capacity, pages),
        'case ' + i + ', capacity ' + capacity)
    }
  }
})
