# Zcash: криминальный детектив

**Zcash Build Weekend · Games & Entertainment · RU / EN**

You trace strangers’ payments. Then investigators trace yours. Which parts of their case can you actually challenge?

[Play locally](#4-installation) · [Reproduce the English demo](docs/DEMO.md) · [Документация на русском](docs/README.md)

**Development branch.** The [jury release v1.0.0](https://github.com/mushi0ma/zcash-game/releases/tag/v1.0.0) matches the recorded demo. This branch adds new investigations, a courtroom cross-examination and a way to [replay the defense or the key decision](docs/REPLAY.md) without overwriting the original save. Four [skippable scenes](docs/STAGING.md) show the selected receipts, the change of perspective, a disclosed memo and the verdict. They use WebGL 2. The game remains playable without it.

## 1. Team

| Team member | Responsibility |
|---|---|
| Beknazar Yerzhanov | Release coordination, playthrough checks and demo preparation |
| Amina Oshakbay | Visual direction, interface design and game design |
| Ramazan Sagyndyk | Game engine, mechanics and verification |
| Ivan Zolotov | Story, characters and dialogue |

**Existing work.** The team had the story, testnet dataset, game engine, RU/EN browser client, artwork, in-game music, payment puzzle and automated tests before the event opened. The recording uses [638a6508e89341e8ec4f9a11760b2c8bd825ea38](https://github.com/mushi0ma/zcash-game/tree/638a6508e89341e8ec4f9a11760b2c8bd825ea38). The review commit may also include later documentation and test tooling.

**Weekend work.** The team prepared the narrated cut from the existing gameplay recording, compared outcomes across disclosure choices, and organized the setup, checks and evidence for review. The film shows the existing playable game.

## 2. Project Description

A shared address can link payments. Does it identify a person? This browser detective story lets players explore that distinction without any previous experience with cryptocurrency.

Investigate two targets, make a deal with Damir or work alone, and decide how much access to give him. In the second act, AQYL investigates you. In court you can challenge one piece of evidence or stay silent. The case review shows the sentence and the money left. There are four endings.

The optional **Payment chain** exercise appears on the third target. It uses fictional examples. Players can rearrange the evidence, retry or skip it without changing their case.

## 3. Zcash Integration

| Source | What players learn |
|---|---|
| [54 saved Zcash testnet transactions](docs/DATA.md) and seven separate funding IDs | Transparent inputs, outputs and amounts can support a trace. A fully shielded payment hides the parties and amount from the public. Entering or leaving a shielded pool can still leave public clues. |
| [Previously decrypted records](data/disclosures.json) | The player decides whether to share access with Damir. An incoming viewing key shows receipts for the account. In this dataset a full viewing key also reveals outgoing activity. Neither authorizes spending. Hiding the comparison cannot revoke access already shared. |
| [Game rules](docs/ENGINE.md) | The story dates, identities, trust, testimony, strength of evidence and sentences are simulated. A match in time or amount alone cannot identify a person. |

The tools use [Zcash Rust libraries](tools/reveal/Cargo.toml) and wasm-bindgen to read transaction bytes. The dataset was prepared with zcash-devtool and [local patches](tools/patches). Normal play uses saved records and precomputed disclosures. It sends no email, funds or requests to the Zcash network. The demo requires no wallet, credentials, node or live decryption.

**Privacy boundary.** Anyone with the build can inspect its static examples, including the saved disclosures. The screen limits what appears at each point in the story. Browser storage holds the action history for the current site and port. Never enter real keys or personal data.

## 4. Installation

Use Node.js 24 and pnpm 12.28.0, as in [CI](.github/workflows/quality.yml). Node.js 22.18 is the minimum supported version. From the root of a Git checkout, install the pinned dependencies, including TypeScript, Vite and Playwright.

```sh
pnpm install --frozen-lockfile
```

## 5. Running the Project

```sh
pnpm dev
```

Open the local address printed by Vite. Select **EN** or **RU** and start the hunt. A clean checkout needs no configuration. Use a separate browser profile to preserve an existing game. For a static build run `pnpm build` followed by `pnpm preview --host 127.0.0.1`.

Для начала нажмите «Начать охоту» и откройте платежи. В журнале выберите «Как продолжить». Меню открывает настройки звука и движения. Esc закрывает журнал, H скрывает текст сцены. [Управление и сохранения](docs/CLIENT.md) · [Панель отладки в режиме разработки](docs/DEBUG.md) · [Редактор звука](docs/SOUND.md)

Open **Notes** at any point for the goal of the current scene and a short explanation of the evidence you can see. After a rejected email, check the reason and the remaining attempts. On the final screen, **Read epilogue** shows two scenes from your ending. Reading does not spend a turn or change the save. A replay can lead to a different ending.

Кнопка «Записки» с рисунком блокнота открывает цель сцены и короткое пояснение. После ошибки в письме там же можно посмотреть причину отказа и число попыток. На итоговом экране выберите «Читать эпилог». [Подробнее о чтении и возврате в игру](docs/CLIENT.md#записки-и-эпилоги).

## 6. Testing

Follow the [recorded route](docs/DEMO.md) in a fresh profile. Compare the two previously decrypted memos, hide them and challenge the first link. Expect **10 years and 0 TAZ**. The case review gives **9 years** for silence on that same path.

For the full suite, install Git, Java 21 and curl. The first run downloads the pinned TLC tool. See [offline setup and diagnostics](docs/QUALITY.md) for local alternatives.

```sh
pnpm exec playwright install chromium
pnpm check
```

Expect a successful exit, ten [finite models](docs/FV.md) and passing [browser and CLI scenarios](quality/verify/features/README.md). Two optional tests are skipped in a clean checkout without the WASM build or local keys. [Verifying the public ledger](docs/DEMO.md#verify-the-public-ledger) requires Rust and does not require keys.

## 7. Project Limitations

- The dataset is a snapshot. The browser cannot verify current chain inclusion. The optional exercise does not use testnet transactions.
- [Two story-calendar discrepancies](docs/CALENDAR.md) remain. The next invoice date cannot reliably be inferred from the payment rhythm. Use the pattern hint to avoid guessing.
- After three unsuccessful emails the story continues with the payout. Trust and evidence can change. Court currently accepts one defense response.
- One writing tab per game is supported. If storage fails, the game can continue in memory. A reload can lose unsaved choices. See the [release audit](docs/AUDIT.md).

## Credits and reuse

The team used Claude and Codex for code, formal models, tests, translation, documentation, staging and demo editing. ChatGPT assisted with [illustrations](public/assets/README.md) under team direction. The English video uses a team-supplied ElevenLabs narration. The game has its own music and effects.

[Audio credits and licenses](docs/SOUND.md#происхождение-и-права) cover VSCO 2 CE and the page turn sample under CC0. The [font directory](public/hunt/type) includes the OFL licenses for Literata, Marck Script and Fira Sans. Third-party materials retain their own terms. The team has not granted a general open-source license for the game.
