// 内置英语文章库。每天按日期自动轮换当日文章，无需联网即可阅读。
// 每篇文章含分段原文与对应的中文译文，用于逐段对照精读。
// 想扩充内容时，按同样结构往数组里追加即可，轮换逻辑会自动适配。

var articles = [
  {
    id: 'a01',
    title: 'The Quiet Power of Small Habits',
    titleZh: '微习惯的安静力量',
    topic: '成长',
    level: '进阶',
    emojiText: '习惯',
    color: '#5B8DEF',
    paragraphs: [
      {
        en: 'Most people believe that real change requires a dramatic decision. Research on human behaviour, however, tells a different story. The habits that reshape a life are usually so small that nobody notices them at first.',
        zh: '大多数人相信，真正的改变需要一个戏剧性的决定。然而，关于人类行为的研究讲的却是另一个故事。真正重塑生活的习惯，往往小到一开始根本没人注意到。'
      },
      {
        en: 'A page read before breakfast, a short walk after lunch, ten minutes of careful practice: each action seems insignificant on its own. But repetition turns a deliberate effort into an automatic routine, and automatic routines consume very little willpower.',
        zh: '早餐前读一页书、午饭后散一小段步、十分钟认真练习：每个动作单独看都微不足道。但重复会把刻意的努力变成自动的流程，而自动的流程几乎不消耗意志力。'
      },
      {
        en: 'This is why ambitious plans so often collapse by February. They demand intense attention every single day, and attention is a limited resource. A modest habit, by contrast, survives bad moods, busy weeks and broken schedules because it asks for almost nothing.',
        zh: '这正是宏大的计划常常在二月就崩塌的原因。它们要求每天投入高度专注，而注意力是一种有限资源。相比之下，一个朴素的习惯能熬过坏心情、忙碌的一周和被打乱的日程，因为它几乎不索取什么。'
      },
      {
        en: 'The lesson is not to aim lower. It is to build a system that keeps working when motivation disappears. Improvement, in the long run, belongs to the people who can continue rather than to the people who can begin.',
        zh: '这里的启示不是把目标定得更低，而是搭建一套在动力消失时仍能运转的系统。长期来看，进步属于那些能够持续的人，而不是那些善于开始的人。'
      }
    ]
  },
  {
    id: 'a02',
    title: 'Why Cities Are Planting More Trees',
    titleZh: '城市为什么在种更多树',
    topic: '环境',
    level: '适中',
    emojiText: '城市',
    color: '#4CAF93',
    paragraphs: [
      {
        en: 'On a hot afternoon, the difference between a shaded street and an open square can be several degrees. City planners have started to treat this gap as a public health issue rather than a matter of decoration.',
        zh: '在炎热的午后，一条有树荫的街道和一片开阔广场之间的温差可以达到好几度。城市规划者已经开始把这个差距当作公共健康议题，而不只是美化问题。'
      },
      {
        en: 'Trees cool the air by releasing water vapour and by blocking direct sunlight. They also filter dust, absorb noise and slow the rush of rainwater into drains. A single mature tree can deliver benefits that no piece of equipment can easily reproduce.',
        zh: '树木通过释放水汽和遮挡直射阳光来给空气降温。它们还能过滤粉尘、吸收噪音、减缓雨水涌入下水道的速度。一棵成熟的树所能提供的效益，是任何设备都难以轻易复制的。'
      },
      {
        en: 'Yet planting is only the beginning. Young trees need water, space for roots and protection from damage, and these costs rarely appear in the optimistic estimates announced at a press conference. Maintenance, not planting, decides whether a green project survives.',
        zh: '然而种下只是开始。幼树需要水、根系生长的空间和免遭破坏的保护，而这些成本很少出现在新闻发布会上那些乐观的估算里。决定一个绿化项目能否存活的是养护，不是栽种。'
      },
      {
        en: 'The most successful programmes share one feature: they involve local residents from the start. When a community helps choose and care for its own street trees, the trees tend to live longer, and the street becomes a place people actually want to walk.',
        zh: '最成功的方案有一个共同点：从一开始就让当地居民参与。当一个社区参与挑选并照看自己街区的树，这些树往往活得更久，街道也真正变成人们愿意走走的地方。'
      }
    ]
  },
  {
    id: 'a03',
    title: 'How Sleep Shapes Memory',
    titleZh: '睡眠如何塑造记忆',
    topic: '科学',
    level: '进阶',
    emojiText: '大脑',
    color: '#8A7BE0',
    paragraphs: [
      {
        en: 'Students often treat sleep as time stolen from study. Neuroscientists would describe it differently: sleep is the period during which the brain decides what is worth keeping.',
        zh: '学生常把睡眠看成被学习偷走的时间。神经科学家的描述却不一样：睡眠是大脑决定哪些东西值得留下的那段时间。'
      },
      {
        en: 'During deep sleep, patterns of activity that occurred while you were awake are replayed, slowly and repeatedly. This replay strengthens some connections and weakens others. Facts practised shortly before bed therefore have a better chance of surviving until morning.',
        zh: '在深度睡眠中，你清醒时出现过的神经活动模式会被缓慢而反复地重放。这种重放会强化一部分连接、削弱另一部分。因此睡前不久复习过的事实，更有可能保留到第二天早上。'
      },
      {
        en: 'The effect is not limited to memory. A tired brain finds it harder to sustain attention, to notice a mistake and to resist an impulsive answer. In an exam, these losses can matter more than the extra hour of revision that replaced the sleep.',
        zh: '影响并不限于记忆。疲惫的大脑更难维持注意力、更难发现错误，也更难压住冲动给出的答案。在考场上，这些损失可能比取代睡眠的那一个小时复习更重要。'
      },
      {
        en: 'The practical advice is unglamorous but reliable. Keep a roughly consistent schedule, stop scrolling late at night, and review the hardest material before you go to bed. Learning does not finish when you close the book.',
        zh: '实用的建议并不花哨，却很可靠：保持大致固定的作息，深夜不再刷手机，把最难的材料放在睡前复习。合上书的时候，学习并没有结束。'
      }
    ]
  },
  {
    id: 'a04',
    title: 'The Return of the Library',
    titleZh: '图书馆的回归',
    topic: '文化',
    level: '适中',
    emojiText: '阅读',
    color: '#E39A5B',
    paragraphs: [
      {
        en: 'When digital books first became popular, many people predicted the end of the public library. Two decades later, library visits in a number of cities are rising again, often among the youngest readers.',
        zh: '电子书刚流行时，很多人预言公共图书馆将要终结。二十年后，不少城市的图书馆到访量重新上升，而且增长往往来自最年轻的读者。'
      },
      {
        en: 'What people seek there is not only access to books. A library offers a quiet desk, reliable heating, free internet and, above all, a place where nobody expects you to buy anything. For students sharing a crowded home, that combination is hard to replace.',
        zh: '人们去那里寻找的不只是书。图书馆提供安静的书桌、稳定的暖气、免费的网络，最重要的是一个没人期待你消费的地方。对于家里拥挤的学生来说，这种组合很难被替代。'
      },
      {
        en: 'Librarians have quietly changed their role as well. They now teach people how to judge online information, help with job applications and run reading groups for children. The building has become a piece of social infrastructure rather than a warehouse of paper.',
        zh: '图书管理员的角色也悄悄变了。他们如今教人如何判断网络信息、协助填写求职申请、为儿童组织读书会。这栋建筑已经成了社会基础设施，而不只是纸张的仓库。'
      },
      {
        en: 'A society that funds such spaces is making a modest but clear statement: some things are better shared than owned. The habit of reading may be private, but the conditions that protect it are public.',
        zh: '一个愿意为这类空间投入的社会，是在做一个朴素而明确的声明：有些东西共享比占有更好。阅读的习惯也许是私人的，但保护它的条件是公共的。'
      }
    ]
  },
  {
    id: 'a05',
    title: 'When Machines Learn to Write',
    titleZh: '当机器学会写作',
    topic: '科技',
    level: '挑战',
    emojiText: 'AI',
    color: '#5B8DEF',
    paragraphs: [
      {
        en: 'A language model does not understand a sentence in the way a reader does. It predicts which word is likely to come next, using patterns learned from an enormous collection of text. The result can still be fluent, useful and, occasionally, completely wrong.',
        zh: '语言模型并不像读者那样理解一个句子。它借助从海量文本中学到的规律，预测下一个词最可能是什么。结果依然可能流畅、有用，偶尔也会彻底出错。'
      },
      {
        en: 'This gap between fluency and truth is the central risk. A confident paragraph with an invented date or a fabricated citation looks identical to a careful one. The reader, not the machine, must supply the habit of checking.',
        zh: '流畅与真实之间的这道缝隙，正是核心风险。一段语气笃定、却编造了日期或文献的文字，看上去和严谨的文字毫无区别。核查的习惯必须由读者来提供，而不是机器。'
      },
      {
        en: 'Used well, the technology removes drudgery. It can draft an outline, simplify a dense passage, suggest a clearer order of ideas and offer a second version of an awkward sentence. Teachers increasingly ask students to explain their edits, because the editing reveals the thinking.',
        zh: '用得好，这项技术能免去苦役：起草提纲、简化晦涩段落、建议更清晰的思路顺序、为别扭的句子给出另一个版本。越来越多老师要求学生解释自己的修改，因为修改过程才显露出思考。'
      },
      {
        en: 'The skill that becomes more valuable is therefore not producing text quickly. It is knowing what to ask, what to keep, and what to throw away. Good judgment has always mattered; it has simply become easier to notice.',
        zh: '因此，变得更值钱的能力不是快速产出文字，而是知道该问什么、该留什么、该扔什么。好的判断力一直重要，只是现在更容易被看见了。'
      }
    ]
  },
  {
    id: 'a06',
    title: 'A Slower Way to Travel',
    titleZh: '慢一点旅行',
    topic: '生活',
    level: '适中',
    emojiText: '旅途',
    color: '#4CAF93',
    paragraphs: [
      {
        en: 'A tightly planned trip promises efficiency: six landmarks in three days, every hour assigned a purpose. Many travellers return with photographs of places they barely remember seeing.',
        zh: '一份排得满满的行程承诺的是效率：三天六个地标，每个小时都被安排了用途。许多旅行者带回来的，是自己几乎不记得看过的地点的照片。'
      },
      {
        en: 'Slow travel begins with a smaller promise. Stay longer in one neighbourhood, walk the same street twice, eat in the same small restaurant until the owner recognises you. Familiarity, oddly, is what makes a place feel different from every other place.',
        zh: '慢旅行从一个更小的承诺开始：在一个街区多住几天，同一条街走两遍，在同一家小馆子吃到老板认得你。奇怪的是，正是熟悉感让一个地方显得与其他任何地方都不同。'
      },
      {
        en: 'There is also a practical argument. Frequent short flights and constant relocation carry a heavy environmental cost, while trains and longer stays usually reduce it. Choosing fewer destinations can be a decision about resources as much as about mood.',
        zh: '还有一个现实的理由：频繁短途飞行和不断换住处带来沉重的环境代价，而火车与更长的停留通常能减少这种代价。少选几个目的地，既是心情上的决定，也是资源上的决定。'
      },
      {
        en: 'None of this requires more money or more time off. It requires tolerating an unplanned afternoon. The most vivid memory of a journey is rarely the monument; it is the conversation that happened because you had nowhere else to be.',
        zh: '这一切都不需要更多钱或更长假期，只需要容忍一个没有安排的下午。一段旅程里最鲜活的记忆，很少是那座纪念碑，而是因为你无处可去才发生的那场对话。'
      }
    ]
  },
  {
    id: 'a07',
    title: 'The Science of Sharing a Meal',
    titleZh: '一起吃饭的科学',
    topic: '心理',
    level: '进阶',
    emojiText: '关系',
    color: '#E39A5B',
    paragraphs: [
      {
        en: 'Eating together is one of the oldest human rituals, and researchers have begun to measure what it actually does. The effects appear in conversation, in mood and even in how much people trust one another afterwards.',
        zh: '同桌吃饭是人类最古老的仪式之一，研究者已经开始测量它究竟带来什么。效果体现在对话里、情绪里，甚至体现在之后人们彼此信任的程度上。'
      },
      {
        en: 'A shared meal imposes a gentle structure. People put down their phones, take turns speaking and respond to small signals such as passing a dish. These ordinary exchanges build a sense of belonging more reliably than an organised team activity.',
        zh: '一顿共同的饭提供了温和的结构。人们放下手机，轮流说话，回应递一下盘子这样细小的信号。这些平常的互动，比精心组织的团建更能稳定地建立归属感。'
      },
      {
        en: 'Experiments suggest that eating the same food can increase cooperation in subsequent negotiations. The finding is modest, but the mechanism is plausible: similarity reduces suspicion, and a table makes similarity visible.',
        zh: '实验显示，吃同样的食物会提升随后谈判中的合作倾向。这个发现不算惊人，但机制说得通：相似性降低戒备，而一张桌子让相似性变得可见。'
      },
      {
        en: 'For students living away from home, a regular dinner with friends may matter more than it looks. It is not merely a break from work; it is a dependable point of contact in a week that otherwise has very few of them.',
        zh: '对离家在外的学生来说，和朋友固定吃顿饭的意义可能比看上去更大。它不只是从学业里抽身休息，更是在一周里本就寥寥无几的、可靠的人际接触点。'
      }
    ]
  },
  {
    id: 'a08',
    title: 'What Coral Reefs Teach Us',
    titleZh: '珊瑚礁教我们的事',
    topic: '自然',
    level: '挑战',
    emojiText: '海洋',
    color: '#4CAF93',
    paragraphs: [
      {
        en: 'A coral reef covers a tiny fraction of the ocean floor, yet it supports an astonishing share of marine species. Its richness comes from cooperation: tiny animals and algae exchange nutrients in a partnership that has lasted millions of years.',
        zh: '珊瑚礁只覆盖海床极小的一部分，却养活了海洋物种中惊人的比例。它的丰饶来自合作：微小的动物与藻类交换养分，这种伙伴关系已经延续了数百万年。'
      },
      {
        en: 'That partnership is fragile. When water stays too warm for too long, the algae leave and the coral loses both its colour and its main source of energy. Scientists call the result bleaching, and repeated events leave little time for recovery.',
        zh: '这种伙伴关系很脆弱。当海水长时间过暖，藻类会离开，珊瑚同时失去颜色和主要能量来源。科学家把这一结果称为白化，而反复发生的事件几乎不留恢复的时间。'
      },
      {
        en: 'Local action cannot lower the temperature of an entire ocean, but it can change how well a reef resists stress. Reducing pollution, limiting destructive fishing and protecting herbivorous fish all improve the odds that a damaged reef can rebuild itself.',
        zh: '地方行动无法降低整片海洋的温度，却能改变一片礁石抵抗压力的能力。减少污染、限制破坏性捕捞、保护食藻鱼类，都会提高受损礁体自我重建的概率。'
      },
      {
        en: 'The wider lesson concerns resilience. A system survives not because it never breaks, but because it keeps enough diversity and enough connections to recover after breaking. That principle applies to forests, to cities and to a student facing a hard term.',
        zh: '更宽的启示关于韧性。一个系统能存续，不是因为它从不破损，而是因为它保有足够多的多样性与连接，能在破损之后恢复。这条原理适用于森林、城市，也适用于正经历艰难学期的学生。'
      }
    ]
  },
  {
    id: 'a09',
    title: 'Learning a Language as an Adult',
    titleZh: '成年人学一门语言',
    topic: '学习',
    level: '进阶',
    emojiText: '语言',
    color: '#8A7BE0',
    paragraphs: [
      {
        en: 'Children seem to absorb a new language without effort, which leads many adults to conclude that they have missed their chance. The comparison is misleading. Adults learn differently, not necessarily worse.',
        zh: '孩子似乎毫不费力就能吸收一门新语言，这让很多成年人认定自己错过了时机。这种比较有误导性。成年人的学习方式不同，却未必更差。'
      },
      {
        en: 'An adult brings a large vocabulary, a sense of grammar and the ability to notice patterns explicitly. What slows progress is rarely memory. It is the discomfort of sounding foolish, and the habit of translating every sentence word by word.',
        zh: '成年人带着庞大的词汇量、语法意识和显性识别规律的能力。拖慢进度的很少是记忆力，而是显得笨拙的别扭感，以及逐词翻译每个句子的习惯。'
      },
      {
        en: 'Reading is the most efficient remedy. A text lets you meet the same words again in slightly different contexts, without the pressure of producing an immediate answer. Keep a short list of the words that keep reappearing, and review them before sleep.',
        zh: '阅读是最有效的补救办法。一篇文章让你在略有差异的语境里反复遇见同样的词，却没有必须立刻作答的压力。把反复出现的词记成一张短清单，睡前复习一遍。'
      },
      {
        en: 'Progress in a language is difficult to observe from one day to the next, much like a habit. Look back after three months instead. The paragraph that once required a dictionary will suddenly read as a sentence, and that is the real measure of change.',
        zh: '语言上的进步很难逐日观察，就像习惯一样。不妨三个月后回看。曾经需要查词典的一段话，会忽然读起来只是一个句子——那才是变化真正的尺度。'
      }
    ]
  },
  {
    id: 'a10',
    title: 'The Value of Doing Nothing',
    titleZh: '什么都不做的价值',
    topic: '心理',
    level: '适中',
    emojiText: '留白',
    color: '#E39A5B',
    paragraphs: [
      {
        en: 'An empty ten minutes now feels like a problem to be solved. We fill a queue, a lift ride and the walk to the classroom with a screen, and then wonder why the day seems to contain no space for a thought of our own.',
        zh: '如今，空出来的十分钟像是一个有待解决的问题。我们用屏幕填满排队、坐电梯和走去教室的路，然后又纳闷：这一天怎么好像没有留给自己想点什么的空间。'
      },
      {
        en: 'When attention is not occupied by an external task, the brain does not simply switch off. It sorts recent experience, connects distant ideas and rehearses future conversations. Researchers describe this quiet activity as the mind wandering, but it is closer to maintenance.',
        zh: '当注意力没有被外部任务占满，大脑并不会干脆关机。它整理近期的经历、连接相隔很远的念头、预演未来的对话。研究者把这种安静的活动称为走神，但它其实更接近维护。'
      },
      {
        en: 'This is why a solution sometimes arrives in the shower or on a familiar bus route. The problem was already loaded; what it needed was a period without fresh input. Constant stimulation keeps the mind busy and leaves it unable to finish anything.',
        zh: '这解释了为什么答案有时出现在洗澡时，或走惯了的公交线上。问题早已载入，缺的只是一段没有新输入的空隙。持续刺激让头脑一直忙碌，也就让它无法完成任何事。'
      },
      {
        en: 'Doing nothing is therefore not wasted time, but it does require a small act of courage. Leave the phone in your pocket for one short walk today. The boredom lasts about two minutes; what follows it is usually worth keeping.',
        zh: '所以，什么都不做并不是浪费时间，但它确实需要一点小小的勇气。今天短途散步时，把手机留在口袋里。无聊大约只持续两分钟，而随后出现的东西，通常值得留下。'
      }
    ]
  }
];

module.exports = {
  articles: articles
};
