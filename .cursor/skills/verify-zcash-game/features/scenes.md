# Сцены и раскрытие

Проверка движка показывает данные выбранной сцены и позволяет сравнить, что видит суд при разных ответах на запрос ключа.

## Подфункции

- `V2` проверяет границу раскрытия, отказ, ключ на входящие и полный ключ после переноса счёта.
- `V3-browser` сверяет состояние после возражения и точный остаток в финале.
- `V4-unreachable` проверяет ошибку на недостижимой сцене.

## Как открыть

Открой `check.html` из сборки под вложенным путём. Параметр `scene` выбирает фазу. Остальные параметры фиксируют ответы или исход возражения.

## Проверка через Playwright

После `pnpm verify --doctor` открой путь в чистом контексте и дождись появления JSON или сообщения `ошибка` в `pre`.

| Путь | Наблюдаемый результат |
|---|---|
| `check.html?scene=defense&hide=separate&key=refuse` | `revealed=null` |
| `check.html?scene=defense&hide=separate&key=incoming` | В раскрытых платежах ровно одна записка |
| `check.html?scene=account&hide=together&key=full` | `revealed=null` до защиты |
| `check.html?scene=defense&hide=together&key=full&account=move&cash=later` | В раскрытом графе есть открытые и оставшиеся закрытыми узлы |
| `check.html?scene=court&dispute=caught` | `verdict.caught=true`, список возможных возражений пуст |
| `check.html?scene=end&receive=fresh&dest=drop&hide=separate&key=refuse&cash=later` | 3 года, `ending=closed`, `money.kept=217000` zatoshi |
| `check.html?scene=account&key=refuse` | Сообщение «до сцены account нельзя дойти» |

## Особенности

- Сцена дополняет неуказанные решения допустимыми ответами. Для сравнения веток фиксируй интересующие решения в URL.
- CLI округляет остаток до четырёх знаков TAZ. Точное число проверяй по JSON финала.
