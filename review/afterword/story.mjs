// Two points of view per ending. The last one holds on Serikova pending a separate art decision.
export const endings = [
  {
    id: 'full', images: ['damir-05', 'defense-sheet'], side: ['right', 'right'], focus: [15, 0],
    title: ['Ключ раскрыл всё', 'The key revealed everything'],
    short: ['Полный след', 'The whole trail'],
    text: [
      ['Я разрешил Дамиру посмотреть операции. Этого хватило, чтобы найти и изъять деньги.',
        'I let Damir see the transactions. That was enough for them to find the money and seize it.'],
      ['Из коридора донёсся голос Марата. «А когда нам с Тимуром их вернут?»',
        'I heard Marat out in the corridor. “So when do Timur and I get our money back?”'],
    ],
    alt: [['Дамир протягивает телефон.', 'Damir holds out his phone.'], ['Скрепка на краю листа из дела.', 'A paper clip at the edge of the case file.']],
  },
  {
    id: 'partial', images: ['damir-witness', 'defense-sheet'], side: ['left', 'left'], focus: [73, 100],
    title: ['Ключ открыл только часть', 'The key revealed only part of the trail'],
    short: ['Часть следа', 'A partial trail'],
    text: [
      ['«А дальше?» Дамир снова посмотрел в выписку. «Дальше не видно».',
        '“And after that?” Damir looked down at the statement again. “That’s as far as I can see.”'],
      ['У меня осталась часть денег. У Марата и Тимура — по копии заявления.',
        'I still had some of the money. Marat and Timur each had a copy of their complaint.'],
    ],
    alt: [['Дамир у микрофона в суде.', 'Damir at the witness microphone.'], ['Карандаш замер над пустой частью листа.', 'A pencil hovers over a blank space on the page.']],
  },
  {
    id: 'closed', images: ['apartment-outside', 'apartment-inside'], side: ['left', 'left'], focus: [100, 100],
    title: ['Ключа нет, деньги так и не нашли', 'No key. The money was never found.'],
    short: ['Без ключа', 'No key'],
    text: [
      ['Я так и не дал Дамиру ключ. Деньги не нашли.',
        'I never gave Damir the key. They never found the money.'],
      ['Я помнил свой остаток до последней цифры. Марат и Тимур наверняка так же помнили, сколько потеряли.',
        'I could remember my balance down to the last digit. I bet Marat and Timur remembered exactly how much they’d lost, too.'],
    ],
    alt: [['Воспоминание. Силуэт в освещённом окне квартиры.', 'A memory. A silhouette in a lit apartment window.'], ['Тот же стол у окна. Свет лампы падает на блокнот.', 'The same desk indoors. Lamplight falls on a notebook.']],
  },
  {
    id: 'needless', images: ['court-04', 'court-04'], side: ['right', 'right'], focus: [7, 7],
    title: ['Ключ не понадобился', 'They didn’t need the key'],
    short: ['Открытый след', 'The public trail'],
    text: [
      ['Когда Дамир отошёл от микрофона, я понял, что мы зря спорили о ключе. Хватило открытых следов.',
        'When Damir stepped away from the microphone, I realised we’d been arguing over the key for nothing. The public trail was enough.'],
      ['Деньги изъяли. Марат разгладил свой чек. Тимур всё ещё сжимал свой в кулаке.',
        'They seized the money. Marat smoothed out his receipt. Timur still had his clenched in his fist.'],
    ],
    alt: [['Серикова с папкой. Мы остаёмся в зале суда.', 'Serikova holds the case file. We stay in the courtroom.']],
  },
]
