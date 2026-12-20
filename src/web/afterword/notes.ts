import type { AttackResult, SceneView } from '../../game/engine.ts'
import { incomingNote } from '../casefall/model.ts'
import { date, messages, money } from '../hunt/letter.ts'
import { candidates, theory } from '../hunt/theory.ts'
import type { Language } from '../i18n.ts'
import { trialText } from '../trial-text.ts'
import { turningText } from '../turning-text.ts'
import { verdictNote } from './notes-verdict.ts'

export type Note = { title: string; tab?: string; text: string; mark?: string; result?: string }
export type FieldNotes = { title: string; goal: string; entries: [Note, ...Note[]] }
type ErrorReason = Exclude<AttackResult, 'ok'>
type Hunt = NonNullable<SceneView['hunt']>

export function errorNote(reason: ErrorReason, language: Language): string {
  const retry = {
    own: ['Сверю, с каких адресов платили вместе.', 'I’ll check which addresses were used together.'],
    stranger: ['Поищу адрес, который встречается в нескольких чеках.', 'I’ll look for an address that appears on several receipts.'],
    amount: ['Сверю суммы в чеках с одним и тем же получателем.', 'I’ll compare receipts for the same recipient.'],
    day: ['По старым чекам день нового счёта не узнать. В образце дата уже есть.',
      'Old receipts don’t tell me when the next invoice is due. The payment pattern fills in the date.'],
  } satisfies Record<ErrorReason, [string, string]>
  return messages[language][reason] + ' ' + retry[reason][language === 'ru' ? 0 : 1]
}

function previousAttempt(hunt: Hunt, trust: number, language: Language): Note | null {
  const last = hunt.tried.at(-1)
  if (!last || last.reason === 'ok') return null
  const ru = language === 'ru'
  return {
    title: ru ? 'Письмо отклонили' : 'Email rejected',
    mark: [hunt.labels.addresses[last.as], date(last.day, language), money(last.amount, language)].join(' · '),
    text: errorNote(last.reason, language),
    result: ru ? `Доверие Дамира ${trust} · Осталось попыток ${hunt.triesLeft}`
      : `Damir’s trust ${trust} · Tries left ${hunt.triesLeft}`,
  }
}

function receipt(hunt: Hunt, language: Language): Note {
  const ru = language === 'ru'
  const first = hunt.txs.find(tx => tx.from.includes(hunt.opened[0]) && tx.to.length === 1)
  const title = ru ? 'Первый чек' : 'First receipt'
  if (!first) return { title, text: ru ? 'TAZ — тестовые монеты Zcash.' : 'TAZ are the coins on Zcash’s test network.' }
  const label = hunt.labels.transactions[first.txid]
  const address = hunt.labels.addresses[first.to[0].address]
  return {
    title,
    mark: label + ' → ' + address,
    text: ru ? `${label} — моя метка платежа. ${address} — адрес, куда ушли деньги. TAZ — тестовые монеты Zcash.`
      : `I marked this payment ${label}. ${address} is the address the money went to. TAZ are the coins on Zcash’s test network.`,
  }
}

function commonInputs(hunt: Hunt, language: Language): FieldNotes['entries'] {
  const ru = language === 'ru'
  const { addresses, transactions } = hunt.labels
  const payment = (tx: Hunt['txs'][number]) => transactions[tx.txid] + ' · ' + tx.from.map(a => addresses[a]).join(' + ')
  const first = hunt.txs.find(tx => tx.from.length === 2 && tx.from.includes(hunt.opened[0])
    && hunt.linked.some(pair => pair.every(a => tx.from.includes(a))))
  const notes: FieldNotes['entries'] = [{
    title: ru ? 'Два входа' : 'Two inputs',
    mark: first && payment(first),
    text: ru ? 'Деньги взяли сразу с двух адресов. Как если бы я достал мелочь из двух карманов. Возможно, оба адреса у одного человека.'
      : 'A payment can draw money from two addresses. Like paying with change from two pockets. One person might control both.',
  }]
  // Reuse the desk's proof. An open transaction on its own is not an accepted link.
  const excluded = candidates(hunt).map(a => theory(hunt, a)).find(item => item?.kind === 'excluded')
  if (excluded?.chain.length === 2) {
    const [a, b] = excluded.chain
    const shared = a.from.find(address => b.from.includes(address))
    if (shared) {
      const middle = addresses[shared], own = addresses[excluded.address]
      notes.unshift({
        title: ru ? 'После сверки' : 'After checking',
        mark: [payment(a), payment(b)].join(' / '),
        text: ru ? `В обоих платежах участвовал ${middle}. Теперь понятно, почему в этом деле я отношу ${own} к Тимуру. Проверю другого получателя.`
          : `${middle} was used in both payments. That’s why I’m treating ${own} as Timur’s in this case. I’ll check another recipient.`,
      })
    }
  }
  return notes
}

export function fieldNotes(frame: SceneView, language: Language): FieldNotes {
  const t = (ru: string, en: string) => language === 'ru' ? ru : en
  const sheet = (title: string, goal: string, first: Note, ...rest: Note[]): FieldNotes => ({ title, goal, entries: [first, ...rest] })
  const trust = t('Доверие Дамира ', 'Damir’s trust ')
  const withdrawals = t('Запас выводов', 'Withdrawals left')
  const balance = (time: number | null) => time === null ? undefined : withdrawals + ' · ' + time
  const estimate = (id: string) => {
    const cost = frame.decision?.options.find(o => o.id === id)?.cost
    return cost && trust + frame.trust + ' → ' + cost.trust + ' · ' + balance(cost.time)
  }
  const channel = frame.destination === 'exchange' ? t('Биржа', 'Exchange')
    : frame.destination === 'drop' ? t('Дроп', 'Money mule') : undefined

  switch (frame.phase) {
    case 'prologue':
      return sheet(t('С чего всё началось', 'Where it began'),
        t('Разберусь, что чужой человек может узнать из одного платежа.', 'What could a stranger learn from a single payment?'), {
          title: t('Открытый платёж', 'Transparent payment'),
          text: t('Как открытка. Любой может прочитать адреса и сумму. А вот имени на ней нет.',
            'Like a postcard. Anyone can read the addresses and the amount. There’s no name on it.'),
        })
    case 'hunt:target1':
    case 'hunt:target2': {
      const hunt = frame.hunt
      if (!hunt) throw new Error('Hunt notes require a visible desk.')
      const last = previousAttempt(hunt, frame.trust, language)
      const marat = frame.phase === 'hunt:target1'
      const entries: FieldNotes['entries'] = marat ? [receipt(hunt, language)] : commonInputs(hunt, language)
      if (last) entries.unshift(last)
      return sheet(marat ? t('Марат', 'Marat') : t('Тимур', 'Timur'),
        last ? t('Что исправить в письме перед новой попыткой?', 'What should I fix before trying again?')
          : marat ? t('Сверю два чека. Кому Марат раз за разом платит одну и ту же сумму?',
          'I’ll compare two receipts. Who keeps getting the same amount from Marat?')
          : t('Найду платёж с двумя входами. Вдруг я принял второй адрес Тимура за адрес поставщика?',
            'I’ll find a payment with two inputs. Could the supplier’s address be one of Timur’s own?'),
        ...entries)
    }
    case 'receive':
      return sheet(t('Второй платёж', 'The second payment'),
        t('Какой адрес дать Тимуру для оплаты?', 'Which address should I give Timur?'), {
          title: t('Повтор адреса', 'Reusing an address'),
          text: t('Если дам тот же адрес, оба чека укажут в одно место. Моего имени там по-прежнему нет.',
            'If I use the same address, both receipts point to one place. They still don’t give my name.'),
        })
    case 'hunt:target3':
      return sheet(t('Третья цель', 'The third target'),
        t('Можно ли связать знакомый адрес хотя бы с одним из этих платежей?', 'Can I link the address I know to either payment?'), {
          title: t('Закрытый платёж', 'Shielded payment'),
          text: t('Вижу две записи. Как два запечатанных конверта. Снаружи у этих платежей не видно ни адресов, ни суммы.',
            'Two entries, like two sealed envelopes. I can see they exist, but the addresses and amounts are hidden.'),
        })
    case 'dest':
      return sheet(t('Теперь ищут меня', 'Now they’re after me'),
        t('Сравню цену посредника с тем, что обо мне узнают на бирже.', 'What will a middleman cost me? What will the exchange reveal about me?'), {
          title: t('Дроп', 'Money mule'),
          text: turningText[language].dropHint + t(' На бирже останется моё имя.', ' If I use the exchange, my name goes on record.'),
        }, {
          title: withdrawals, mark: frame.time === null ? undefined : t('Осталось ', 'Remaining ') + frame.time,
          text: t('Часы не тикают. Число показывает, сколько раз я успею вывести деньги частями до задержания.',
            'There’s no countdown. The number tells me how many separate withdrawals I can make before I’m caught.'),
        })
    case 'hide':
      return sheet(t('След денег', 'The money trail'),
        t('Что останется на виду, если я переведу деньги так?', 'What will still be visible if I move the money this way?'), {
          title: t('Похожие суммы', 'Similar amounts'), mark: channel,
          text: t('Если с одной стороны ушло почти столько же, сколько пришло с другой, это зацепка. Но как доказать, что деньги те же?',
            'Nearly the same amount going in and coming out would be a lead. But how could anyone prove it was the same money?'),
        })
    case 'key':
      return sheet(t('Просьба Дамира', 'Damir’s request'),
        t('Какую часть своей выписки я готов показать Дамиру?', 'How much of my statement am I willing to show Damir?'), {
          title: t('Ключ просмотра', 'Viewing key'), tab: t('Ключ', 'Key'), mark: channel,
          text: t('Как дать прочитать выписку по одному счёту. Дамир сможет видеть операции, но потратить деньги этим ключом нельзя.',
            'It’s like letting Damir read a statement for one account. He can see transactions, but the key can’t spend my money.'),
        }, {
          title: t('Входящие', 'Incoming only'), result: estimate('incoming'),
          text: t('Дамир увидит, что пришло на этот счёт. Куда я потом отправил деньги, этот ключ ему не покажет.',
            'Damir can see what came into this account. This key won’t show him where I sent the money afterwards.'),
        }, {
          title: t('Полный доступ', 'Full viewing key'), tab: t('Полный', 'Full'), result: estimate('full'),
          text: t('В этом деле Дамир увидит и поступления, и расходы по этому счёту. Если он поделится ключом, выписку прочтут и другие.',
            'In this case Damir can see money coming in and going out of this account. If he shares the key, others can read the statement too.'),
        })
    case 'account':
      return sheet(t('Другой счёт', 'A different account'),
        t('Оставить деньги на счёте, который видит Дамир?', 'Should I keep the money in the account Damir can see?'), {
          title: t('Граница доступа', 'What the key covers'), mark: channel,
          text: t('Дамир сохранит доступ к старому счёту. Даже если он увидит перевод с прежнего счёта, этот ключ не откроет выписку нового.',
            'Damir can still view the old account. Even if he sees money leave that account, the key won’t open the new account’s statement.'),
        })
    case 'cash':
      return sheet(t('Время на вывод', 'Time to cash out'),
        t('Вывести всё сразу или разбить сумму на части?', 'Should I cash out all at once or in smaller amounts?'), {
          title: t('До задержания', 'Before arrest'), mark: channel, result: balance(frame.time),
          text: t('Если растяну вывод на недели, могу не успеть забрать всё. Сверюсь с числом оставшихся выводов.',
            'If I spread it over weeks, I might not get it all out. I’ll check how many withdrawals I have left.'),
        })
    case 'defense': {
      const page = sheet(t('Защита', 'The defense'),
        t('Что Дамир видел сам, а о чём только догадывается?', 'What did Damir see for himself? What did he assume?'), {
          title: t('Возражение', 'Objection'),
          text: t('Вопросы можно менять. Для суда у меня один ответ. Сверю слова Дамира с материалами, прежде чем его подтвердить.',
            'I can rethink my questions. I get one final answer in court. I’ll check Damir’s words against the case file before I commit.'),
        })
      if (incomingNote(frame, language)) page.entries.push({
        title: t('После раскрытия', 'After disclosure'),
        text: t('В выписке рядом с этим платежом есть memo. Это записка к переводу. Её видно здесь, потому что владелец поделился ключом.',
          'This payment has a memo. It’s a note attached to the transfer. I can read it here because the account owner shared a viewing key.'),
      })
      return page
    }
    case 'court':
      return sheet(trialText[language].verdict, t('За что мне дали этот срок?', 'What led to my sentence?'), verdictNote(frame, language))
    case 'end':
      return sheet(trialText[language].review, t('Какое решение я бы изменил?', 'Which decision would I change?'), verdictNote(frame, language), {
        title: t('Сыграть иначе', 'Try another path'),
        text: t('Повтор защиты или решения о ключе идёт в копии. Исходный финал остаётся на месте.',
          'Replaying the defense or the key decision uses a copy. My original ending stays intact.'),
      })
  }
}
