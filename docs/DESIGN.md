# Техническое задание на движок

[Справочник](README.md) · [Контракт движка](ENGINE.md) · [Игровой клиент](CLIENT.md) · [Проверка моделей](FV.md)

Партия работает локально. Игрок исследует публичные платежи, принимает решения, сравнивает версии следствия и отвечает в суде. Клиент показывает источник каждого вывода, срок и остаток. Одному прохождению соответствует один журнал. Сервер, облачные сохранения, новые транзакции и многопользовательский режим вне объёма.

## Пользователи

![Варианты использования](diagrams/use-cases.svg)

| Задача | Критерий приёмки |
|---|---|
| Игрок изучает доску | Открыть можно только видимый адрес. Ошибка связи не расходует попытку. После третьего неверного письма партия продолжается |
| Игрок выбирает ключ | До защиты нет раскрытия. При отказе оно отсутствует и на суде. На входящем ключе нет исходящих записок |
| Игрок защищается | Ответ принимается единожды. Защита может изменить оценку улики и срок. У каждого из четырёх итогов есть достижимый путь |
| Клиент перезагружается | Подтверждённые ходы дают тот же View. Старая ревизия и неверная история не меняют текущую позицию |
| Разработчики повторяют случай | Экспорт из песочницы даёт тот же отпечаток View в другой вкладке. Сравнение двух защит не меняет исходный ход |

## Ход партии

Схема показывает состояния из [Game.tla](../quality/fv/Game.tla). Внутрифазные действия свёрнуты. Семантика решений и событий приведена в [контракте клиента](ENGINE.md).

```mermaid
stateDiagram-v2
  state "Legend" as legend {
    lg0: Игрок
    lg1: Следствие
    lg2: Суд
  }
  class lg0 blue
  class lg1 teal
  class lg2 orange
  s0: Пролог
  s1: Первая цель
  s2: Вторая цель
  s3: Адрес приёма
  s4: Третья цель
  s5: Канал вывода
  s6: Способ перевода
  s7: Запрос ключа
  s8: Счёт
  s9: Темп вывода
  s10: Защита
  s11: Приговор
  s12: Итог
  [*] --> s0
  s0 --> s1: начать
  s1 --> s2: письмо, образец, поручение или третья ошибка
  s2 --> s3: письмо, образец, поручение или третья ошибка
  s3 --> s4: тот же или новый
  s4 --> s5: продолжить
  s5 --> s6: дроп или биржа
  s6 --> s7: открыто или со скрытием
  s7 --> s10: открытый вывод
  s7 --> s8: скрытие и полный ключ
  s7 --> s9: скрытие, иной ответ
  s8 --> s9: остаться или перейти
  s9 --> s10: сразу или частями
  s10 --> s11: возразить или молчать
  s11 --> s12: продолжить
  class s0 blue
  class s1 blue
  class s2 blue
  class s3 blue
  class s4 blue
  class s5 teal
  class s6 teal
  class s7 teal
  class s8 teal
  class s9 teal
  class s10 orange
  class s11 orange
  class s12 orange
```

Договориться с Дамиром под обещание можно один раз в любой из двух охот. Обычное поручение доступно и без обещания. [Модель Pact](FV.md#слово-дамиру) отдельно учитывает условие договора и его исполнение. На третьей цели учебный лист работает внутри фазы и не добавляет записей в журнал.

Две охоты дают по четыре возможных счётчика ошибок. Адрес приёма и канал вывода дают четыре комбинации. Для каждой комбинации есть три открытых маршрута и по восемь маршрутов через совместное или раздельное скрытие. Получаются 76 маршрутов. С учётом молчания и доступных возражений имеем 484 исхода суда на пару счётчиков и 7 744 проверяемых варианта. Отдельные истории писем с одинаковыми счётчиками здесь объединены.

## Процесс хода

![BPMN локальной партии](diagrams/turn.svg)

[Редактируемый процесс BPMN 2.0](diagrams/turn.bpmn). При ошибке записи игра продолжает работать в памяти. При ошибке расчёта сессия сохраняет последний исправный кадр.

```mermaid
sequenceDiagram
  actor P as Игрок
  participant U as Клиент
  participant S as Адаптер и сессия
  participant E as act и view
  participant C as Суд и граф
  participant L as Хранилище
  P->>U: Выбор или возражение
  U->>S: dispatch(action, revision)
  alt Старый экран или повтор хода
    S-->>U: Причина отказа и текущая ревизия
  else Текущая ревизия
    S->>E: act(state, action, data)
    alt Недопустимое действие
      E-->>S: Отказ без изменения партии
      S-->>U: Показать причину
    else Принятый ход
      E-->>S: Следующее состояние и события
      S->>E: view(next, data)
      opt Фаза защиты, суда или итога
        E->>C: Материалы дела и разрешённое раскрытие
        C-->>E: Обвинения, срок, остаток
      end
      E-->>S: Следующее представление
      opt Записываемое действие в обычной партии
        S->>L: Записать версию и историю ходов
        L-->>S: Сохранено или только в памяти
      end
      S-->>U: Новая ревизия, View и события
      U-->>P: Результат хода, затем новая сцена
    end
  end
```

## Сессия и восстановление

```mermaid
stateDiagram-v2
  [*] --> Boot
  state "Загрузка данных" as Boot
  state "Ошибка данных" as Failed
  state "Проверка истории" as Replay
  state "Новая партия" as New
  state "В игре" as Game
  state "Итог" as Over
  state "Песочница разработчика" as Debug
  state "Отклонённая история" as Bad
  Boot --> Failed: нет обязательного файла
  Failed --> Boot: повтор
  Boot --> Replay: есть сохранение
  Boot --> New: нет сохранения
  Boot --> Debug: отдельный вход разработки
  Replay --> Bad: версия или ход недопустимы
  Bad --> New: начать заново
  Replay --> Game: допустимый префикс
  Replay --> Over: пройденная партия
  New --> Game: пролог
  Game --> Game: принятый ход или отказ
  Game --> Over: фаза end
  Over --> New: новая игра
  Debug --> Debug: ход, шаг назад или смена сцены
  Debug --> [*]: закрыть без записи
```

## Типы и зависимости

Engine и Court обозначают модули. Replay описывает JSON экспорта с индексами ходов. Ноль или один объект Preview разрешён до начала охоты.

```mermaid
classDiagram
direction TB
class Session {
  -GameState state
  -number revision
  +dispatch(action, revision) Turn
  +current() Frame
  +export() string
  +restore(text) Turn
  +reset() Frame
}
class GameState {
  Phase phase
  Choices choices
  Wrong wrong
  Board board
  DisputeId dispute
  Victim pact
  Victim[] delegated
}
class Engine {
  +newGame() GameState
  +act(state, action, data) Result
  +view(state, data) View
  +projectScene(view, reveal) SceneView
}
class SceneView {
  Phase phase
  string mode
  boolean canReveal
  Graph graph
  VisibleDispute[] disputes
}
class GameData {
  string dataset
  Step[] steps
  PublicTx[] ledger
  Cast cast
  +disclose(kind) Disclosure
}
class View {
  Phase phase
  Preview preview
  Observer observer
  Hunt hunt
  Pact pact
  Decision decision
  string account
  boolean canContinue
  Progress progress
  Dispute[] disputes
  Lesson[] lessons
}
class Court {
  +disputable(state, data)
  +judge(state, data) Verdict
}
class Graph {
  GraphNode[] nodes
  Payment[] payments
  Link[] links
}
class Verdict {
  Charge[] charges
  Money money
  EndingId ending
  number years
  string disputeResult
  boolean caught
}
class Replay {
  number version
  string dataset
  Move[] actions
}
Session "1" *-- "1" GameState : владеет
Session ..> Replay : сохраняет
Session ..> Engine : вызывает
Engine ..> GameData : читает
Engine ..> View : строит
View ..> SceneView : проекция
SceneView *-- "1" Graph : выбранная доска
Engine ..> Court : запрашивает
View *-- "1..2" Graph : обычный и раскрытый
View *-- "0..1" Verdict : от защиты
Court ..> Verdict : вычисляет
```

## Приоритеты MoSCoW и приёмка SMART

| Приоритет | Объём |
|---|---|
| Must | 13 фаз, четыре финала, две локализации, границы ключей и совместимость журнала. Повторный ввод не должен приводить к лишнему решению |
| Should | Воспроизводимое сравнение двух защит в песочнице, прохождение при отказе хранилища или аудио, необязательная сверка с WASM |
| Must | [Постановку суда](STAGING.md) можно пропустить. [Повтор защиты](REPLAY.md) в отдельной копии сохраняет исходную партию |
| Won’t | Облачные сохранения, реальные переводы и создание кошельков в браузере |

Перед выпуском на точном коммите должен пройти [полный набор проверок](QUALITY.md). В сборке нужно воспроизвести все четыре исхода, восстановить партию после обновления и дойти до разбора на обоих языках. Для [демонстрационного маршрута](DEMO.md) контрольный результат при молчании — 8 лет и 0 TAZ. После возражения о совпадении сумм в копии той же партии — 4 года и 0,0196 TAZ. Ориентир первого прохождения в 10–15 минут требует замера с новыми игроками.
