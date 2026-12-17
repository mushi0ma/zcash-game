# Проверка изменений

Из корня репозитория выполните `pnpm install --frozen-lockfile`, затем `pnpm exec playwright install chromium` и `pnpm check`. Можно задать `CHROMIUM_PATH` для установленного Chromium. Нужны Git, Java 21, Python от 3.11 для теста провайдера, Node от 22.18 и pnpm. При первом запуске TLC понадобится curl и доступ к выпуску tla2tools на GitHub. Для автономного запуска укажите проверенный jar 1.7.4 в `TLA2TOOLS`.

| Что проверяем | Как повторить |
|---|---|
| Изоляция слоёв и отсутствие нового долга | `pnpm lint`, на PR сравниваем с базовой ревизией |
| [Календарь Р8](CALENDAR.md) | `pnpm calendar`. Сравнение с базой PR разрешает только снимать известные отклонения |
| Провайдер строки Codex | `pnpm statusline`, пять проверок по stdio без регистрации |
| Правила игры, граф и звук | `WALLETS_DIR=/dev/null pnpm test` |
| Типы и сборка | `pnpm build` |
| Модель TLA+ и достижимость на реальных данных | `pnpm fv` и [границы проверки](../.cursor/skills/verify-zcash-game-fv/SKILL.md) |
| Терминал и браузер | `pnpm build`, затем `pnpm verify` по [карте функций](../.cursor/skills/verify-zcash-game/features/README.md) |

Общий запуск использует сохранённые данные. Без локального WASM пропускается сверка ledger с сырыми байтами, без ключей — живая расшифровка. Их отсутствие видно в отчёте. В CI используются те же команды на событии pull request. Результаты хранятся в `.quality/report.json` и `.quality/verify/`. Не публикуйте логи с ключами, полными графами и адресами.

Для Codex и Cursor в репозитории есть единый источник инструкций. Прочитайте [проверку игры](../.cursor/skills/verify-zcash-game/SKILL.md) при изменении пользовательского пути и [формальную проверку](../.cursor/skills/verify-zcash-game-fv/SKILL.md) при изменении состояний или правил. Поддерживайте карту и соответствие модели через pstack maintain-verification-skill и maintain-formal-verification-skill. Ошибку продукта воспроизводите отдельным тестом. При изменении обещания укажите решение команды и пересмотрите критерий вместе с моделью.

Новые правила, веса улик и тексты согласуются с командой. Результат проверки прилагается к PR. Слияние выполняет владелец.

## Строка состояния Codex CLI

Опциональная установка для одной машины требует Python 3.11 или новее. Из корня проекта скопируйте проверенную версию в отдельный каталог, чтобы смена ветки не меняла код подключённого провайдера.

```sh
pnpm statusline
install -D -m 700 quality/statusline/statusline.py "$HOME/.codex/statuslines/zcash-game/statusline.py"
codex mcp add zcash-game-statusline -- python3 -u "$HOME/.codex/statuslines/zcash-game/statusline.py"
codex features enable tui_extensions_statusline
```

В новом Codex CLI откройте `/statusline` → Choose a status line provider → «Проверки zcash-game». Провайдер проверяет SHA и отпечаток файлов последнего локального `pnpm check`. После коммита или изменения файлов результат устаревает. Пара чисел у модели означает количество состояний и переходов. Счётчик Р8 показывает, сколько согласований календаря осталось при успешном запуске проверок. Вне проекта провайдер возвращает пустую строку. Для возврата к обычной строке выберите Default status line, затем удалите сервер через `codex mcp remove zcash-game-statusline`.
