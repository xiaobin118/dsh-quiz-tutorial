function LabPage({ t, course, objective }) {
      const skill = objective?.knowledgeId
      const [choice, setChoice] = useState(labForTopic(skill) || 'replacement')
      const peer = !!course && choice === 'peer'
      const task = peer ? { courseId: course.id, title: t('peer.title') }
        : labDescriptor(choice, course?.id, skill, t)
      const Panel = { replacement: PageReplacementLab, tlb: TlbPage, coding: CodingPage }[choice]
      const key = JSON.stringify([task.courseId, objective?.id, choice])
      return h('main', { className: 'dsht-workspace dsht-stack dsht-guided' },
        h('header', { className: 'dsht-stack dsht-controls' },
          h('small', null, course?.title || t('teacher.lab'), objective && labForTopic(skill) === choice ? ' · ' + objective.title : ''),
          h('h1', null, task.title),
          h('nav', { className: 'dsht-actions', 'aria-label': t('teacher.lab') },
            LAB_IDS.map(id => h('button', { type: 'button', key: id, 'data-lab': id,
              'aria-current': choice === id ? 'page' : undefined, onClick: () => setChoice(id) },
              t('guided.' + id + '.tab'))),
            course ? h('button', { type: 'button', 'data-lab': 'peer',
              'aria-current': peer ? 'page' : undefined, onClick: () => setChoice('peer') }, t('peer.tab')) : null),
          h('small', null, t('guided.temporary')),
          !peer ? h('details', { key },
            h('summary', null, t('guided.about'), ' · ', task.id, ' v', task.version),
            h('p', null, t('guided.prerequisites'), ' · ', task.prerequisites.join(' / ')),
            h('p', null, t('guided.topic'), ' · ', task.knowledgeIds.join(', ')),
            h('p', null, task.reference), h('p', null, task.source)) : null),
        peer ? h(PeerPage, { t, courseId: course.id, key }) : h(Panel, { t, task, key }))
    }
