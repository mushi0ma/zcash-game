# VIEWING KEY (working title)

A 10–15 minute browser game about what a blockchain shows and what it hides. You play a crypto scammer: first you read other people's transparent payments, then an investigator reads yours, and in court your accomplice hands over whatever viewing key you gave them. No ending lets you walk free.

- **Category:** Games & Entertainment
- **Team:** TODO
- **License:** TODO
- **Submitted commit:** TODO

## How it uses Zcash

- Every payment in the story is a real **Zcash testnet** transaction: 54 of them, covering all branches. `data/txids.json` lists them.
- The graph is built only from public fields: transparent inputs and outputs, and the value balance of shielded pools.
- The court scene can decrypt shielded notes and memos with a real viewing key, inside the browser (Rust compiled to WASM). The key is never sent anywhere. Without the key or the built module it uses a recorded decryption of the same transactions.
- The player can give away a full viewing key or an incoming-only one. The game shows the difference.

## Run and test

Needs Node 22.18+ (developed on Node 26) and pnpm. No wallet or node is required. Rust is needed only for live decryption.

```
pnpm install
pnpm dev        # then open /check.html; the game page is TODO
pnpm test       # game rules, every combination of choices, data against raw transactions
pnpm play       # text version of the whole game (Russian)
```

Live decryption needs Rust with the `wasm32-unknown-unknown` target and `wasm-bindgen-cli` 0.2.129:

```
pnpm wasm       # builds tools/reveal into src/reveal
```

This also enables the test that checks `data/ledger.json` against raw transaction bytes.

## Privacy and limitations

- **Links between shielded operations are guesses.** Only payments are facts. The confidence numbers are game balance, not forensic statistics.
- **A viewing key proves what is in a wallet, not who owns it.** In the game ownership comes from testimony.
- **Zcash has no way to open someone's shielded transactions without a key.** The investigator never does.
- **Story time is not block time.** The story spans weeks; the transactions were sent within about 20 minutes. Amount matching uses story time.
- **The viewing key is not in this repository.** Without it the court scene uses a recorded decryption of the same transactions (`data/disclosures.json`).
- Testnet coins have no value. Testnet can be reset, so raw transactions are stored in `data/raw.json`.
- Everyone in the story is fictional, including the AQYL agency. Fraud is shown schematically and the game is not a guide.

## Existing work and AI

- Built for this event. TODO: list anything made before it.
- Libraries: librustzcash (orchard, zcash_primitives, zcash_keys and others), wasm-bindgen, TypeScript, Vite.
- Transactions were sent with zcash-devtool, with one small patch in `tools/patches`.
- The game engine, data tools, tests and docs were written with major help from Claude (Anthropic). TODO: AI use in art, text and interface.

More: [data and graph format](docs/DATA.md), [engine API](docs/ENGINE.md) (both in Russian).
