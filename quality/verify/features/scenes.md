# Сцены и раскрытие

[Карта проверок](README.md) · [Запуск и отчёты](../../../docs/QUALITY.md)

Проверка движка показывает данные выбранной сцены и позволяет сравнить, что видит суд при разных ответах на запрос ключа.

## Подфункции

- `V1-browser` проверяет данные пролога во всех 13 фазах.
- `V2` проверяет границу раскрытия, отказ, ключ на входящие и полный ключ после переноса счёта.
- `V3-browser` сверяет состояние после возражения и точный остаток в финале.
- `V4-unreachable` проверяет отказ на недостижимой сцене и на ещё не принятом решении.

## Как открыть

Открой `check.html` из сборки под вложенным путём. Параметр `scene` выбирает фазу. Остальные параметры фиксируют ответы или исход возражения.

## Проверка через Playwright

После `pnpm verify --doctor` открой путь в чистом контексте и дождись появления JSON или сообщения `ошибка` в `pre`.

| Путь | Наблюдаемый результат |
|---|---|
| `check.html?scene=prologue` | `observer=player`, `preview.location=court`, только два маркера `sealed-1` и `sealed-2` с `opened=false`. Граф пуст, `revealed=null`, `verdict=null` |
| `check.html?scene=defense&hide=separate&key=refuse` | `revealed=null` |
| `check.html?scene=defense&hide=separate&key=incoming` | В раскрытых платежах ровно одна записка |
| `check.html?scene=account&hide=together&key=full` | `revealed=null` до защиты |
| `check.html?scene=defense&receive=fresh&dest=drop&hide=together&key=full&account=move&cash=later` | В графе есть раскрытые узлы. Все три вывода нового счёта в later остаются закрытыми |
| `check.html?scene=court&dispute=caught` | `verdict.caught=true`, список возможных возражений пуст |
| `check.html?scene=end&receive=fresh&dest=drop&hide=separate&key=refuse&cash=later` | 3 года, `ending=closed`, `money.kept=217000` zatoshi |
| `check.html?scene=account&key=refuse` | Сообщение «до сцены нельзя дойти с выбранными параметрами» |
| `check.html?scene=account&account=move` | Сообщение «account: к этой сцене решение ещё не принято» |

## Особенности

- После пролога во всех фазах `preview=null`.
- Сцена дополняет неуказанные решения допустимыми ответами. Для сравнения веток фиксируй интересующие решения в URL.
- CLI показывает остаток в TAZ с точностью до восьми знаков. В JSON финала остаток указан в zatoshi.

Для V4 проверьте также неизвестное поле, повтор ключа и спор в прологе. Ошибка не должна отражать введённое значение.
