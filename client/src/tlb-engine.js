// One address space, 8-bit addresses and 16-byte pages. Only a null
// mapping denotes a nonresident page. Neither the table nor the trace
// simulates a fault handler, so a repeat fault remains a fault.
function parseTlbAddresses(text) {
  if (typeof text !== 'string') return null
  const parts = text.trim().split(/\s*[,，]\s*|\s+/, 25)
  if (parts.length > 24 || parts.some(part => !/^[0-9]{1,3}$/.test(part))) return null
  const addresses = parts.map(Number)
  return addresses.every(value => value <= 255) ? addresses : null
}

function tlbTrace(addresses, capacity, table) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 4
    || !Array.isArray(addresses) || !addresses.length || addresses.length > 24
    || !Array.isArray(table) || table.length !== 16) return null
  for (const address of addresses) {
    if (!Number.isInteger(address) || address < 0 || address > 255) return null
  }
  for (const pfn of table) {
    if (pfn !== null && (!Number.isInteger(pfn) || pfn < 0 || pfn > 15)) return null
  }

  // Fully associative, least recently used first. Every step owns a
  // separate snapshot so stepping backwards cannot disturb another frame.
  const entries = []
  return addresses.map(address => {
    const vpn = Math.floor(address / 16)
    const offset = address % 16
    const index = entries.findIndex(row => row.vpn === vpn)
    const pfn = index < 0 ? table[vpn] : entries[index].pfn
    let evicted = null
    let action = 'fault'
    if (pfn !== null) {
      action = index < 0 ? 'miss' : 'hit'
      if (index >= 0) entries.splice(index, 1)
      if (entries.length === capacity) evicted = entries.shift().vpn
      entries.push({ vpn, pfn })
    }
    const physical = pfn === null ? null : pfn * 16 + offset
    return { address, vpn, offset, pfn, physical, action, evicted, tlb: entries.map(row => ({ ...row })) }
  })
}
