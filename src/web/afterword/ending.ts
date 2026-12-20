import type { SceneView } from '../../game/engine.ts'
import { node } from '../elements.ts'
import { money } from '../hunt/letter.ts'
import type { Language } from '../i18n.ts'
import { trialText } from '../trial-text.ts'

type Ending = NonNullable<SceneView['verdict']>['ending']
type Copy = { title: string; paragraphs: readonly [string, string] }

const stories: Record<Ending, Record<Language, Copy>> = {
  full: {
    ru: {
      title: 'Ключ раскрыл всё',
      paragraphs: [
        'Я разрешил Дамиру посмотреть операции. Этого хватило, чтобы найти и изъять деньги.',
        'Из коридора донёсся голос Марата. «А когда нам с Тимуром их вернут?»',
      ],
    },
    en: {
      title: 'The key revealed everything',
      paragraphs: [
        'I let Damir see the transactions. That was enough for them to find the money and seize it.',
        'I heard Marat out in the corridor. “So when do Timur and I get our money back?”',
      ],
    },
  },
  partial: {
    ru: {
      title: 'Ключ открыл только часть',
      paragraphs: [
        '«А дальше?» Дамир снова посмотрел в выписку. «Дальше не видно».',
        'У меня осталась часть денег. У Марата и Тимура — по копии заявления.',
      ],
    },
    en: {
      title: 'The key revealed only part of the trail',
      paragraphs: [
        '“And after that?” Damir looked down at the statement again. “That’s as far as I can see.”',
        'I still had some of the money. Marat and Timur each had a copy of their complaint.',
      ],
    },
  },
  closed: {
    ru: {
      title: 'Ключа нет, деньги не изъяли',
      paragraphs: [
        'Я так и не дал Дамиру ключ. Деньги у меня изъять не смогли.',
        'Я помнил свой остаток до последней цифры. Марат и Тимур наверняка так же помнили, сколько потеряли.',
      ],
    },
    en: {
      title: 'No key. No money seized.',
      paragraphs: [
        'I never gave Damir the key. They couldn’t seize the money from me.',
        'I could remember my balance down to the last digit. I bet Marat and Timur remembered exactly how much they’d lost, too.',
      ],
    },
  },
  needless: {
    ru: {
      title: 'Для изъятия ключ не понадобился',
      paragraphs: [
        'Дамир отошёл от микрофона. Чтобы изъять деньги, им хватило и других улик.',
        'Деньги изъяли. Марат разгладил свой чек. Тимур всё ещё сжимал свой в кулаке.',
      ],
    },
    en: {
      title: 'They could seize the money without the key',
      paragraphs: [
        'Damir stepped away from the microphone. They had enough other evidence to seize the money.',
        'They seized the money. Marat smoothed out his receipt. Timur still had his clenched in his fist.',
      ],
    },
  },
}

const shots = {
  full: ['damir-05', 'clip'],
  partial: ['damir-witness', 'pencil'],
  closed: ['apartment-outside', 'apartment-inside'],
  needless: ['court-04', 'court-04'],
} satisfies Record<Ending, [keyof typeof art, keyof typeof art]>

const art = {
  'damir-05': { image: 'damir-05', ru: 'Дамир протягивает телефон.', en: 'Damir holds out his phone.' },
  clip: { image: 'defense-sheet', ru: 'Скрепка на краю листа из дела.', en: 'A paper clip at the edge of the case file.' },
  'damir-witness': { image: 'damir-witness', ru: 'Дамир у микрофона в суде.', en: 'Damir at the witness microphone.' },
  pencil: { image: 'defense-sheet', ru: 'Карандаш замер над пустой частью листа.', en: 'A pencil hovers over a blank space on the page.' },
  'apartment-outside': { image: 'apartment-outside', ru: 'Воспоминание. Силуэт в освещённом окне квартиры.', en: 'A memory. A silhouette in a lit apartment window.' },
  'apartment-inside': { image: 'apartment-inside', ru: 'Тот же стол у окна. Свет лампы падает на блокнот.', en: 'The same desk indoors. Lamplight falls on a notebook.' },
  'court-04': { image: 'court-04', ru: 'Серикова с папкой. Мы остаёмся в зале суда.', en: 'Serikova holds the case file. We stay in the courtroom.' },
}

// A key limited to incoming payments can complete a public trail. Only the verdict selects the story.
export function endingStory(frame: SceneView, language: Language) {
  if (frame.phase !== 'end' || !frame.verdict) return null
  const { ending, years, money: funds } = frame.verdict
  return {
    ending, ...stories[ending][language],
    years: trialText[language].years(years),
    kept: money(funds.kept, language),
  }
}

export function endingPage(frame: SceneView, language: Language, page: 0 | 1): HTMLElement {
  const story = endingStory(frame, language)
  const root = node('article', 'epilogue-frame')
  if (!story) return root
  root.dataset.story = story.ending
  root.dataset.page = String(page + 1)
  const shot = shots[story.ending][page]
  const image = node('img', '')
  image.alt = art[shot][language]
  image.onerror = () => image.remove()
  image.src = import.meta.env.BASE_URL + 'hunt/art/' + art[shot].image + '.png'
  const picture = node('div', 'epilogue-art', image)
  picture.dataset.shot = shot
  const text = trialText[language]
  const facts = node('div', 'epilogue-facts',
    node('span', '', text.term + ' ', node('b', '', story.years)),
    node('span', '', text.kept + ' ', node('b', '', story.kept)))
  root.append(picture, node('div', 'epilogue-copy',
    node('p', 'epilogue-overline', language === 'ru' ? 'После суда' : 'After the trial'),
    node('h2', 'epilogue-title', story.title), facts, node('p', 'epilogue-voice', story.paragraphs[page])))
  return root
}
