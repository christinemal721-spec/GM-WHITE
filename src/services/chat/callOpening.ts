// Only explicit names or direct forms of address. No cross-session lookup.
export function validCallName(value?: string) {
  const name = value?.trim()
  if (!name || !/^(?:[\p{Script=Han}]{1,6}|[A-Za-z][A-Za-z0-9_’'-]{0,19})$/u.test(name)) return
  if (
    /^(我|你|您|大家|自己|朋友|主人|用户|助手|亲爱的|早|晚上好|在吗|你好|怎么.*|什么.*|.*[吗呢呀啊吧]|user|assistant|there|everyone|me|you|by|bye|the|a|an|and|to|as|it|in|for|at|on|with|back|again|my|from|how|what|can|dear|baby|hello|hi|hey|ok|能听见.*|在不在|你在.*)$/i.test(
      name
    )
  )
    return
  return name
}

export function callNames(
  profile: string,
  turns: { user: string; assistant: string }[],
  model: string
) {
  let assistant = validCallName(
    profile.match(
      /(?:^|\n)(?:你叫|你是|你的名字是|角色名[：:]|your name is )\s*([^（(，,。！!、\s]+)/i
    )?.[1]
  )
  let user = validCallName(
    profile.match(
      /(?:^|\n)(?:用户(?:名|昵称)[：:]|用户叫|我的名字是|我叫|叫我|call me )\s*([^（(，,。！!、\s]+)/i
    )?.[1]
  )
  const direct = (text: string) =>
    validCallName(
      text.match(
        /^[“"「]?(?:你好[呀啊]?|早上好|早安|晚安|晚上好|喂|hi|hello|hey)[，,、 ]+\s*([^\s。？！?!，,.”」]+)(?=[。？！?!，,.”」]|$)/i
      )?.[1]
    )
  let addressedPeer: string | undefined
  let addressedUser: string | undefined
  for (const turn of turns) {
    const line = turn.user.trim()
    const mine = validCallName(
      line.match(
        /^(?:以后|请|你可以|你就|还是|就)?(?:叫我(?!你|他|她)|称呼我为|我的名字是|我叫(?!你|他|她)|call me |my name is )\s*([^\s，,。！!.]+)(?=\s*(?:[，,。！!.]|$))/i
      )?.[1]
    )
    const theirs = validCallName(
      line.match(
        /^(?:以后|从现在起)?(?:你就叫|你的名字是|我叫你|your name is )\s*([^\s，,。！!.]+)(?=\s*(?:[，,。！!.]|$))/i
      )?.[1]
    )
    assistant = theirs || assistant
    user = mine || user
    addressedPeer = direct(line) || addressedPeer
    addressedUser = direct(turn.assistant.trim()) || addressedUser
  }
  return {
    assistant: assistant || addressedPeer || (/^deepseek(?:-|$)/i.test(model) ? 'DeepSeek' : model),
    user: user || addressedUser,
  }
}

export function callHello(
  now: Date,
  last: number,
  ended: number,
  previous: string[],
  en: boolean,
  roll = Math.random()
) {
  const h = now.getHours()
  const gap = last > 0 ? (now.getTime() - last) / 60000 : Infinity
  const again = ended > 0 && now.getTime() >= ended && now.getTime() - ended < 120000
  const phrases = again
    ? [
        ['喂，接着说。', 'Hey, go on.'],
        ['嗯，又接上了。', 'Hey, we’re back.'],
      ]
    : gap >= 0 && gap < 5
      ? [
          ['嗯，你说。', 'Hey, go ahead.'],
          ['喂，刚才说到哪儿了？', 'Hey, where were we?'],
          ['嗯，接着聊。', 'Hey, let’s pick up there.'],
        ]
      : gap >= 10080 && last > 0
        ? [
            ['好久没聊了，最近怎么样？', 'It’s been a while. How’ve you been?'],
            ['嘿，好久不见。', 'Hey, it’s been a while.'],
          ]
        : now.getMonth() === 0 && now.getDate() === 1
          ? [['喂，新年好啊。', 'Hey, happy New Year.']]
          : h < 5 || h >= 23
            ? [
                ['喂，还没睡呀？', 'Hey, still up?'],
                ['嗯，我在听。', 'Hey, I’m listening.'],
              ]
            : h < 10
              ? [
                  ['早啊，睡得怎么样？', 'Morning. Sleep well?'],
                  ['喂，早呀。', 'Hey, good morning.'],
                ]
              : now.getDay() === 5 && h >= 18
                ? [['嘿，周五过得怎么样？', 'Hey, how was your Friday?']]
                : h >= 18
                  ? [
                      ['喂，今天过得怎么样？', 'Hey, how was your day?'],
                      ['嘿，晚上好。', 'Hey, good evening.'],
                    ]
                  : [
                      ['喂，今天怎么样？', 'Hey, how’s your day going?'],
                      ['嘿，想聊点什么？', 'Hey, what’s on your mind?'],
                    ]
  const pool = [
    ...phrases,
    ['喂，我在。', 'Hey, I’m here.'],
    ['嗯，你说呀。', 'Hey, go ahead.'],
  ].map((pair) => pair[en ? 1 : 0])
  const fresh = pool.filter((line) => !previous.includes(line))
  const choices = fresh.length ? fresh : pool.filter((line) => line !== previous.at(-1))
  return choices[Math.floor(roll * choices.length)]
}
