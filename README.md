# Zcash: The First Hunt

**Zcash Build Weekend · Games & Entertainment · v1.1.0 · English / Русский**

[Справочник на русском — «Zcash: криминальный детектив»](docs/README.md)

Damir tells the court, “I saw where our money went.” You gave him a key that shows what came **in**. Can he prove where it went?

In this browser detective game set in Astana, you investigate two strangers, use their payment habits to impersonate a supplier, then face the same kind of investigation yourself. Ask Damir how he knows. You get one objection.

[Start locally](#4-installation) · [Follow the 2:48 demo](docs/DEMO.md) · [Run the checks](#6-testing)

## 1. Team

| Team member | Responsibility |
|---|---|
| Beknazar Yerzhanov | Release coordination, playthrough checks and demo preparation |
| Amina Oshakbay | Visual direction, interface design and game design |
| Ramazan Sagyndyk | Game engine, mechanics and verification |
| Ivan Zolotov | Story, characters and dialogue |

### What we built during the weekend

- **Two investigations.** [Compare three receipts for Marat, then test a theory about Timur](docs/TWO-HUNTS.md). An address that looks like a supplier's can turn out to belong to the target.
- **A change of perspective.** [Check the third target's records](docs/WINDOW.md) and see which traces you left for AQYL. You can review the cost of a cash-out route before confirming it.
- **A second chance in court.** [Question Damir and present evidence](docs/HEARING.md). [Replay the defense or the key decision](docs/REPLAY.md) in a copy and compare it with your original ending.
- **Presentation and guidance.** We added the [animated verdict and three close-ups](docs/STAGING.md), [scene goals, explanations and four illustrated epilogues](docs/CLIENT.md#записки-и-эпилоги), and expanded browser and model checks. We recorded a new English walkthrough.

**Pre-existing work.** Before the event, the team had the story, saved Zcash testnet dataset, core game and sentencing rules, RU/EN browser client, initial artwork and music, optional payment puzzle and automated tests. The [earlier playable build](https://github.com/mushi0ma/zcash-game/tree/638a6508e89341e8ec4f9a11760b2c8bd825ea38) is preserved with updated documentation in [v1.0.0](https://github.com/mushi0ma/zcash-game/releases/tag/v1.0.0). The release in this README uses the same dataset and sentencing weights.

**AI assistance.** The team used ChatGPT image generation for [game illustrations and textures](public/assets/README.md), Claude and Codex for implementation, formal models, testing, translation, writing and demo production, and ElevenLabs for the English voice-over. The team directed the artwork, reviewed the story and gameplay, and selected the final cut.

## 2. Project Description

Look for recurring payments, decide what they tell you, and test your account of events in court. **Notes** explains the current goal and the consequences of an unsuccessful attempt. The optional **Payment chain** puzzle on the third target uses fictional records. It can be retried or skipped without changing the case.

The trial separates a clue from proof. In the filmed case, two similar amounts appear on opposite sides of a shielded pool. Questioning that link can change the sentence from **8 years to 4**. Both fraud counts still stand because the emails remain in the case file. Other decisions can produce different evidence, sentences and endings.

## 3. Zcash Integration

| Source | What the player can learn |
|---|---|
| [54 recorded Zcash testnet transactions and seven separate funding IDs](docs/DATA.md) | Transparent inputs, recipients and amounts can reveal patterns. A fully shielded transfer hides its parties and amount from public view. Transfers into and out of the shielded pool can still leave public clues. |
| [Previously decrypted testnet records](data/disclosures.json) | The player chooses what to share with Damir. The incoming viewing key reveals deposits to the relevant account. In this dataset a full viewing key also reveals outgoing activity on that account. Neither key lets the holder spend funds. |
| [Game rules](docs/ENGINE.md) | The people, dates, testimony, trust, evidence scores, seizure and sentences belong to the fictional case. The game decides how much weight to give a link. |

The team used zcash-devtool with [local patches](tools/patches) to prepare the dataset. The optional [Rust and WebAssembly tooling](tools/reveal/Cargo.toml) reads recorded transaction bytes using Zcash libraries. The game and the film use saved disclosures. No live decryption, wallet or node is required. Playing sends no payments, emails or requests to the Zcash network.

**Privacy boundary.** Anyone with the build can inspect its static examples, including memo text. Hiding a comparison changes what is on screen. It cannot revoke access already granted. Never enter personal information or real keys.

## 4. Installation

Use Git, Node.js 24 and pnpm 12.28.0 as in [CI](.github/workflows/quality.yml). The minimum supported Node.js version is 22.18. To get the exact submission from a fresh directory, run the following commands.

```sh
git clone --branch v1.1.0 --single-branch https://github.com/mushi0ma/zcash-game.git
cd zcash-game
pnpm install --frozen-lockfile
```

If you already have the release checkout, run only the install command at its root. Use `git rev-parse HEAD` to print the full commit SHA.

## 5. Running the Project

```sh
pnpm dev
```

Open the local address printed by Vite. Choose **EN** or **RU** and start the hunt. A fresh browser profile preserves any existing game at that address. To run a production build, use `pnpm build` followed by `pnpm preview --host 127.0.0.1`.

The menu controls sound and motion. Press **Esc** to return from a document or skip a cinematic. Click or tap to skip an animation. After the trial, open **Case review** and choose **Read epilogue** or **Try another path**.

**По-русски.** Выберите «Начать охоту». У Марата сравните чеки, у Тимура проверьте версию о получателе. Если непонятно, что искать, откройте «Записки». В финале выберите «Сыграть иначе», чтобы проверить другой ответ в отдельной копии дела.

[Controls and saves](docs/CLIENT.md) · [Development sandbox](docs/DEBUG.md) · [Sound editor](docs/SOUND.md)

## 6. Testing

**Reproduce the film.** In a fresh profile, follow the [step-by-step route](docs/DEMO.md). Send both correct emails yourself. Reuse the address, select the exchange, shield both payments together, give Damir incoming access and withdraw all at once.

| Same case | Sentence | Money left | Money laundering |
|---|---:|---:|---|
| Remain silent | 8 years | 0 TAZ | Proven |
| Replay the defense and challenge evidence item 01 | 4 years | 0.0196 TAZ | Not proven |

**Full local checks.** Install Java 21 and curl. The first run fetches the pinned TLC tool. [Setup and troubleshooting](docs/QUALITY.md) includes an offline option and instructions for using a system Chromium.

```sh
pnpm exec playwright install chromium
pnpm check
```

The suite covers static checks, documentation links, the calendar baseline, tests, the production build, [ten finite models](docs/FV.md) and [browser and CLI scenarios](quality/verify/features/README.md). In a clean checkout two optional checks skip when WASM or local testnet keys are unavailable. The [public ledger check](docs/DEMO.md#verify-the-public-ledger) needs Rust and no keys.

## 7. Project Limitations

- This is a snapshot. The browser does not verify current chain inclusion. An address or a similar amount alone cannot establish a person's identity.
- [Two story-calendar discrepancies](docs/CALENDAR.md) remain. Marat’s invoice falls outside the expected rhythm. One of Timur’s payments predates its source in the story. Use the payment pattern to send the email.
- After three failed emails, the story continues with the payout. Trust and evidence can still change. The defense has one final response.
- Browser storage holds the action history for the site's origin. Use one writing tab per game. If a save fails, reloading can lose unsaved choices. Replays last in memory until you leave or reload.
- The four cinematic sequences require WebGL 2. With reduced motion enabled or WebGL unavailable, the game still shows the outcome and remains playable.

## Credits and reuse

[Audio credits and licenses](docs/SOUND.md#происхождение-и-права) cover the VSCO 2 CE instrument samples and page turn under CC0. The [font directory](public/hunt/type) contains OFL licenses for Literata, Marck Script and Fira Sans. Third-party materials retain their own terms. The team has not granted a general open-source license for the game.
