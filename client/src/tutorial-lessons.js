// Local teaching prompts. They neither inspect free-form responses nor grade them.
const TUTORIAL_LESSONS = {
  gqa: {
    ask: ['在注意力计算里，Q 和 K 怎样决定权重？权重又怎样作用于 V？猜猜 GQA 中查询头与 KV 头怎样配对。',
      'How do Q and K determine attention weights, and how are those weights applied to V? How might GQA pair queries with KV heads?'],
    explain: ['GQA 把查询头分组。组内各查询头使用同一对 K、V 头，但仍分别计算注意力权重。生成时每组只需缓存一份 KV。',
      'GQA groups query heads. Each group shares one K and V pair, but each query head computes its own attention weights. Decoding caches one KV pair per group.'],
    example: ['8 个查询头均分给 2 个 KV 头时，每 4 个查询头共享一对 K、V。头维度相同，KV 缓存是 8 个 KV 头时的四分之一。',
      'With 8 query heads and 2 KV heads, each group of 4 queries shares one K and V pair. At equal head width, the KV cache is one quarter of that with 8 KV heads.'],
    counterexample: ['设同组两个查询分别更接近不同的键。即使 KV 完全相同，两个查询得到的注意力权重也一定相同吗？',
      'Two queries in one group favor different keys. Even with identical KV inputs, must their attention weights match?'],
    hints: [
      ['先分别画出查询头与 KV 头，哪一侧需要跨生成步骤缓存？', 'Draw query heads and KV heads separately. Which side is cached across decoding steps?'],
      ['给每个 KV 头画一个组，把查询头均匀分进去。', 'Draw one group per KV head and distribute query heads evenly.'],
      ['每组查询头数等于查询头总数除以 KV 头数。固定其余条件，缓存大小与 KV 头数成正比。',
        'Divide the query head count by the KV head count for group size. With other dimensions fixed, cache size scales with the KV head count.'],
    ],
    selfExplain: ['用自己的话解释为何共享 KV 可以减少缓存，却仍能让不同查询关注不同位置。',
      'Explain in your own words how sharing KV saves cache space while different queries can still attend to different positions.'],
    verify: ['某层有 24 个查询头，KV 头从 24 个减到 6 个。其他条件不变，每组有几个查询头？KV 缓存减少了百分之几？说明推理。',
      'A layer has 24 query heads. Its KV head count drops from 24 to 6, all else equal. How many queries share a group, and by what percentage does the KV cache shrink? Justify both answers.'],
    summarize: ['总结查询头、KV 头和缓存大小的关系，写出一条仍需验证的假设。',
      'Summarize the link between query heads, KV heads and cache size. Name one assumption still worth testing.'],
  },
  mutex: {
    ask: ['两个线程都先读锁状态再写入占用标记，可能同时进入临界区吗？给出操作顺序。',
      'Two threads each read a lock flag and then mark it busy. Can both enter the critical section? Give an execution order.'],
    explain: ['调用 mutex.lock() 依赖互斥获取的保证。实现可用原子比较交换把检查空闲和抢占合为一步。临界区内的每条指令仍可被调度器打断。',
      'A mutex lock call relies on exclusive acquisition. An implementation can atomically compare and swap a free flag to claim it. Instructions inside the critical section can still be interrupted.'],
    example: ['线程 A 把锁从空闲原子地改为占用。线程 B 尝试同样的操作时发现锁已占用，必须等 A 释放后才有机会成功。',
      'Thread A atomically changes free to busy. Thread B tries the same operation, finds the lock busy and must wait for release before it can succeed.'],
    counterexample: ['即使单次读和写各自原子，线程 A 读到空闲后暂停，线程 B 也读到空闲，两者随后都写占用。哪一步破坏了互斥？',
      'Even with atomic reads and writes, thread A reads free and pauses. Thread B reads free too. Both then write busy. Where did mutual exclusion break down?'],
    hints: [
      ['标出第一次读取锁状态和第一次修改之间的间隙。', 'Mark the gap between the first read of the lock and its first update.'],
      ['在这个间隙切换到另一个线程，它会看见什么？', 'Switch to the other thread in that gap. What does it see?'],
      ['尝试用一次原子比较交换完成检查和占用，只允许成功者进入。', 'Use one atomic compare-and-swap to check and claim the lock. Let only the successful caller enter.'],
    ],
    selfExplain: ['分别说明锁 API 对调用方的保证和底层原子操作的作用。持锁线程被抢占会怎样？',
      'Explain the lock API guarantee and the role of the underlying atomic operation. What if the lock holder is preempted?'],
    verify: ['两个线程用原子交换把同一锁标记设为占用，只有返回旧值为空闲时才进入。若成功者刚交换完就被抢占，另一个线程能进入吗？用返回值说明。',
      'Two threads atomically exchange a shared lock flag for busy and enter only if the old value was free. The winner is immediately preempted. Can the other thread enter? Reason from the returned value.'],
    summarize: ['总结互斥获取需要保护的状态变化，并列出一条调用锁 API 时仍须遵守的规则。',
      'Summarize the state transition protected by lock acquisition and one rule callers of the lock API must still follow.'],
  },
  tlb: {
    ask: ['TLB 刚清空时，处理器访问一个已驻留的页。缓存会命中吗？一定会缺页吗？',
      'The TLB is empty. The CPU accesses a resident page. Is it a hit? Must it cause a page fault?'],
    explain: ['TLB 缓存虚拟页号到物理页框号的映射。在本实验中，未命中时查页表。页已驻留就填入缓存，否则报告缺页。地址转换保留页内偏移。',
      'A TLB caches virtual page to physical frame mappings. In this lab a miss triggers a page table lookup. A resident page fills the cache. A nonresident page faults. Translation preserves the offset.'],
    example: ['每页 16 字节，虚拟地址 42 的页号是 2，偏移为 10。若页表将页 2 映射到页框 9，物理地址为 9 × 16 + 10 = 154。',
      'With 16-byte pages, virtual address 42 is on page 2 at offset 10. If page 2 maps to frame 9, the physical address is 9 × 16 + 10 = 154.'],
    counterexample: ['把页 2 的映射从 TLB 淘汰，保留它的驻留页表项。再次访问会缺页吗？这能否反驳“未命中就缺页”？',
      'Evict page 2 from the TLB but keep it resident. Will the next access fault? Does a miss always imply a page fault?'],
    hints: [
      ['把虚拟地址拆成页号和偏移。', 'Split the virtual address into page and offset.'],
      ['查找 TLB 时比较页号。想想同一页的不同偏移能否共用映射。', 'Compare page numbers in the TLB. Can two offsets on the same page share a mapping?'],
      ['未命中后检查页表驻留位。页框号为 0 也可以表示有效映射。', 'On a miss, check the page table for residency. Frame zero can be a valid mapping.'],
    ],
    selfExplain: ['用一次具体访问解释 TLB 未命中与缺页的区别。', 'Use one concrete access to explain how a TLB miss differs from a page fault.'],
    verify: ['每页 16 字节。TLB 初始为空，虚拟页 5 映射到页框 0。依次访问地址 83、93，分别说明查找结果和物理地址。',
      'Pages hold 16 bytes. Start with an empty TLB and page 5 mapped to frame 0. Trace the lookup and physical address for accesses to 83 and 93.'],
    summarize: ['概括 TLB、页表与页内偏移各自的作用。', 'Summarize the roles of the TLB, the page table and the offset.'],
  },
  general: {
    ask: ['你想解释哪个现象？先独立给出一个预测和理由。', 'What phenomenon do you want to explain? Start with your own prediction and reason.'],
    explain: ['从材料中找出一条规则，拆成适用条件、作用机制和可观察结果。缺少材料时先标出待核实的条件。',
      'Break one rule from your material into conditions, mechanism and observable outcome. If no material is available, mark the assumptions to check.'],
    example: ['选一个满足条件的最小案例，写下输入、关键一步和结果。', 'Choose a minimal case meeting the conditions. Write its input, key step and outcome.'],
    counterexample: ['只去掉一个必要条件，构造一个让原结论失效的案例。', 'Remove one necessary condition and construct a case where the original conclusion fails.'],
    hints: [
      ['先圈出问题中的已知条件。', 'Identify the givens in the question.'],
      ['找出一条把已知条件与目标联系起来的规则。', 'Find a rule connecting the givens to the goal.'],
      ['先用最小输入逐步推演，再检查每一步的前提是否成立。', 'Trace a minimal input step by step, then check each assumption.'],
    ],
    selfExplain: ['不用原文，向初学者解释关键一步为什么成立。', 'Without quoting the text, explain to a beginner why the key step works.'],
    verify: ['换一个没见过的输入，独立预测结果，给出理由和一种检验方法。', 'Use a new input. Predict the outcome independently, justify it and propose a check.'],
    summarize: ['写下一条可复用的规则、它的适用边界和一个仍未解决的问题。', 'Write a reusable rule, its limits and one open question.'],
  },
}

function tutorialLessonTopic(session) {
  const skill = session.prerequisiteId || session.topicKnowledgeIds[0]
  if (['os.tlb', 'vm.tlb', 'tlb'].includes(skill)) return 'tlb'
  const terms = session.prerequisiteId ? [session.prerequisiteId] : [session.goal, ...session.topicKnowledgeIds]
  for (const term of terms) {
    const words = term.replace(/[._-]/g, ' ')
    if (/\b(gqa|grouped query attention)\b|分组查询注意力/i.test(words)) return 'gqa'
    if (/\bmutex(es)?\b|互斥锁/i.test(words)) return 'mutex'
  }
  return 'general'
}

function tutorialReviewGuide(session) {
  const { decision, inconclusive, hasMisconception, hasMissing } = session.review
  if (decision === 'reject') return ['ask', '你已拒绝本次评价。重新提问，先说出自己的判断。', 'You rejected this assessment. Revisit the question with your own reasoning.']
  if (inconclusive) return ['selfExplain', '证据仍不确定。用自己的话补充推理。', 'The evidence is inconclusive. Walk through your reasoning in your own words.']
  if (hasMisconception) return ['counterexample', '复核标出了可能的误区。试用反例检查原来的假设。', 'Your review flags a possible misconception. Test the assumption with a counterexample.']
  if (hasMissing) return [session.hintLevel < 3 ? 'hint' : 'explain', '复核标出了缺失环节。补全这一环再试。', 'Your review flags a missing step. Fill that gap before trying again.']
  const steps = session.checkpoints.filter(type => type !== 'pause' && type !== 'resume')
  if (steps.at(-3) === 'verify') return ['summarize', '已复核验证步骤。总结理由和仍有疑问的地方。', 'You reviewed the verification step. Summarize the reasoning and any remaining questions.']
  return ['verify', '本次复核未标出缺口。用新情境验证理解。', 'This review flags no gaps. Check your understanding in a new setting.']
}

function tutorialLesson(session, english) {
  if (!validateTutorialSession(session)) return ''
  const index = english ? 1 : 0
  const step = session.currentStep
  if (step === 'review') return tutorialReviewGuide(session)[index + 1]
  if (step === 'prerequisite') return english
    ? 'What does ' + session.prerequisiteId + ' mean, and why is it needed for your original goal?'
    : '先修知识 ' + session.prerequisiteId + ' 是什么意思？原目标中的哪一步需要它？'
  if (step === 'respond') return english
    ? 'Review your reasoning against the claim. Flag gaps or uncertainty, correct the assessment or reject it.'
    : '对照主张检查推理。标出遗漏和不确定之处，也可以修正或拒绝评价。'
  if (step === 'skip') return english
    ? 'Skipped. Choose a different check or summarize what remains open. Skipping provides no evidence of mastery.'
    : '已跳过。可以换一种方式验证，或总结遗留问题。跳过不提供掌握证据。'
  const topic = TUTORIAL_LESSONS[tutorialLessonTopic(session)]
  return (step === 'hint' ? topic.hints[session.hintLevel - 1] : topic[step])?.[index] ?? ''
}

function tutorialNext(session) {
  const actions = tutorialActions(session)
  if (!actions.length) return null
  if (actions.includes('resume')) return 'resume'
  if (actions.includes('respond')) return 'respond'
  if (actions.includes('review')) return 'review'
  const candidate = session.currentStep === 'review' ? tutorialReviewGuide(session)[0] : {
    explain: 'example', example: 'selfExplain', counterexample: 'selfExplain',
    skip: 'verify', summarize: 'finish',
  }[session.currentStep]
  return actions.includes(candidate) ? candidate : null
}
