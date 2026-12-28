// Catalogue metadata only. Experiments never register executable actions or storage.
const LAB_IDS = ['replacement', 'tlb', 'coding']

function labForTopic(knowledgeId) {
  if (typeof knowledgeId !== 'string') return null
  const suffix = knowledgeId.split(/[._-]/).at(-1)
  if (suffix === 'fifo' || suffix === 'lru') return 'replacement'
  if (suffix === 'tlb') return 'tlb'
  if (['os.translate', 'vm.translate'].includes(knowledgeId)) return 'coding'
  return null
}

function labDescriptor(id, courseId, skill, t) {
  if (!LAB_IDS.includes(id)) return null
  const topics = { replacement: ['fifo', 'lru'], tlb: ['tlb'], coding: ['os.translate'] }
  const key = field => t('guided.' + id + '.' + field)
  const limits = {
    replacement: { frames: [1, 6], page: [0, 99], accesses: [1, 32] },
    tlb: { addresses: [0, 255], capacity: [1, 4], accesses: [1, 24], pageSize: 16 },
    coding: { address: [0, 255], frames: [0, 15], pages: 16, pageSize: 16 },
  }
  return {
    id, version: 1, courseId: courseId ?? null, title: key('title'),
    knowledgeIds: labForTopic(skill) === id ? [skill] : topics[id],
    goal: id === 'replacement' ? t('lab.goal') : key('goal'),
    prerequisites: [t('guided.pages'), ...(id === 'coding' ? [t('guided.js')] : [])],
    limits: limits[id],
    steps: id === 'coding' ? ['implement', 'test', 'explain']
      : ['predict', 'step', 'compare', ...(id === 'tlb' ? ['explain', 'verify'] : [])],
    question: id === 'replacement' ? t('lab.predict') : key('question'),
    reference: key('reference'), hints: id === 'coding' ? [1, 2, 3].map(n => t('coding.hint' + n)) : [key('first'), key('second')], source: key('source'),
  }
}
