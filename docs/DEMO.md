# The First Hunt · English demo guide

For the exact screens in the recording, use [the jury release](https://github.com/mushi0ma/zcash-game/releases/tag/v1.0.0). The development version changes the investigations and the trial.

[Install and run](../README.md#4-installation) · [Game controls](CLIENT.md) · [Data and privacy](DATA.md) · [All documentation](README.md)

**Games & Entertainment · 2 min 46 s · English voice and interface**

The film follows one game on [638a6508e89341e8ec4f9a11760b2c8bd825ea38](https://github.com/mushi0ma/zcash-game/tree/638a6508e89341e8ec4f9a11760b2c8bd825ea38). It opens with a glimpse of the later conversation with Damir. The rest follows the player from the prologue to the case review. The close-ups come from the same browser capture. Timings refer to the edit, not a limit on play.

## Follow the recording

Use a fresh profile, select **EN** and choose **Start the hunt**. To preserve a previous save, use another browser profile for each run.

| Film time | Player action | Evidence to look for |
|---|---|---|
| 00:00–00:16 | Meet Damir in the opening cut, then begin the hunt. | A winter night in Astana. The player is already looking back from the courtroom. |
| 00:16–00:37 | Examine Marat’s T1. Compare T2 and T4. Follow the hint, review the draft and send using the pattern. | Three transparent payments share the recipient and amount. These are saved Zcash testnet examples. The game sends no money. |
| 00:37–00:57 | Call Damir on Timur’s screen. Promise to show incoming payments. Choose a new address. | Damir takes this job. Remember the exact promise when he asks for the key. |
| 00:57–01:26 | Open **Payment chain** at the third target. Use 21:11 and 21:17 as links, 21:09 as a lead and 21:14 as unknown. Check the result and continue. | The target’s known address cannot be linked publicly to either shielded payment. The separate exercise uses fictional data. Similar timing and amount give a lead. Shared addresses support a path. |
| 01:26–01:41 | Open the AQYL case file. Choose the money mule and shield both amounts together. | The investigation now follows the player. The intermediary takes 30%. |
| 01:41–02:02 | Share the full viewing key, keep the old account and withdraw in varying amounts over several weeks. | The player grants more access than promised. Damir can see outgoing activity on the account but cannot spend funds with the key. |
| 02:02–02:23 | Compare the public record with the viewing key data. Read both memos and hide the comparison. | The prosecution asks for nine years. These memos were decrypted in advance. Hiding them does not undo the disclosure. |
| 02:23–02:46 | Challenge the first link between two addresses, confirm, then open the case review. | The key contradicts this objection. The sentence is **10 years** and the balance is **0 TAZ**. Silence would have meant nine years. |

## Test the central choice

Replay the same route through the money mule and joint shielding. Vary access and **remain silent**. Keep the original account when prompted. Use the same withdrawal pace throughout. These are separate runs, outside the recorded story.

| Access given to Damir | Promise | Visible memos | Sentence | Remaining |
|---|---|---:|---:|---:|
| Full, keep old account | Kept | 2 | 9 years | 0 TAZ |
| Incoming only | Kept | 1 | 4 years | 0.00665 TAZ |
| Refuse | Broken | 0 | 5 years | 0.00217 TAZ |

The incoming view shows Damir’s request. Full access adds the outgoing message about his share. Refusal leaves the comparison unavailable and breaks the promise, affecting testimony. These sentences are consequences of the game’s evidence rules on this route.

## Verify the public ledger

For an optional check against saved transaction bytes use Rust with the wasm32-unknown-unknown target and wasm-bindgen-cli 0.2.129. On Linux, run this in a clean checkout after [installation](../README.md#4-installation).

```sh
pnpm wasm
WALLETS_DIR=/dev/null node --test --test-name-pattern='ledger.json' test/game.test.ts
```

Expect the matching test to pass without a skip. This verifies the local public ledger against recorded bytes. It does not establish inclusion in the current chain or perform a fresh decryption. The normal build reads [saved disclosures](../data/disclosures.json). The public files are inspectable.

## Release checklist

1. Run the [full suite](QUALITY.md) on the intended commit. Verify both languages, muted play, mobile controls and the recorded outcome.
2. Confirm the [team, existing work and credits](../README.md#1-team). Check judge access to the repository and the exact commit using an authorized read-only account.
3. Review the final audio and picture. Post the approved video in the [submission topic](https://t.me/zcashkz/595) and copy its message link.
4. Run `git rev-parse HEAD` in the submitted checkout. Use that full hash and the video post link in the [entry form](https://buildz.cash/submit). Check the [event FAQ](https://buildz.cash/#faqs) and retain the confirmation.
