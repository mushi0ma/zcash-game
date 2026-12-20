# The First Hunt · Reproduce the English demo

[Install and run](../README.md#4-installation) · [Controls and saves](CLIENT.md) · [Data and privacy](DATA.md) · [Documentation index](README.md)

**v1.1.0 · Games & Entertainment · 2 min 48 s · English narration and interface**

Can Damir prove that the money he saw arrive was the money that reached the exchange? On this route, stay silent and you get **8 years**. Replay the defense and challenge his claim to reduce the sentence to **4 years**.

The film uses [game code from commit 077137f3cac21899af973aa2fd6ecbeae8e83e17](https://github.com/mushi0ma/zcash-game/tree/077137f3cac21899af973aa2fd6ecbeae8e83e17). It combines browser gameplay, close-ups, and separate captures of the game's animations. The times below refer to the edit. You can take as long as you need.

## Follow the recording

Use a fresh browser profile to preserve an existing save. Select **EN**. Complete both investigations yourself without calling Damir. The opening shot of Damir comes from the trial later in the same case.

| Film time | What to do | What to check |
|---|---|---|
| 00:13 | Select **Start the hunt**. On Marat's screen, open **Compare receipts**. Select **T1**, **T2**, then **T4**. | All three transparent payments went to A2. Each was 0.008 TAZ. |
| 00:37 | Choose **Review email**, then **Send using pattern**. | The warning says the email will remain in the case file. Look for **Email accepted.** |
| 00:45 | On Timur's screen, open **Test a theory**. Select **A2**, then **T5**. Choose **Check for common inputs**. | A1 and A4 paid together. Each investigation has its own address labels. |
| 00:52 | Open **Input A4**. Select **T7** and choose **Check for common inputs** again. | This time A4 and A2 paid together. The game rules out A2 as the supplier. |
| 00:57 | Switch to **A3**. Choose **Review email**, then **Send using pattern**. Select **Same address** for the second victim. | T6, T3, and T5 each paid 0.012 TAZ to A3. Both victims now have the same address for you. |
| 01:01 | At **Third target**, select **Check the address**, then **Continue to Act II**. | Both payments are fully shielded. Neither public record shows the parties or the amount. You cannot link either payment to the target. |
| 01:20 | Select **To my exchange account**, then **Choose the exchange**. Choose **Shield both amounts in one transaction**. | AQYL links the cases through your reused address. The exchange account carries your name. |
| 01:26 | Select **Give him the incoming viewing key**. Withdraw **All at once**. | You let Damir see deposits into your account. The key cannot show him outgoing payments or let him spend funds. |
| 01:38 | In **Defense**, choose **Remain silent**, then **Confirm silence**. Open **Case review** after the verdict. | You get **8 years**. Investigators seize the money. You have **0 TAZ** left. |

## Replay the defense

1. **01:51** · Select **Try another path**, then **Replay the defense**. This opens a [copy of the case](REPLAY.md) with the same payments and the same key.
2. **01:54** · Scroll to **Court record**. Select **Compare with viewing key data**. Read the English translation of Damir's incoming memo. Select **Hide viewing key data** and return to the questions.
3. **02:01** · Ask **How do you know it was the same money?** Damir changes his account from "I saw" to "I figured."
4. **02:14** · Ask **Can you trace it all the way through?** Under **Exhibits**, select **Present** beside **01 · Similar amounts entered and left the shielded pool**.
5. **02:19** · Compare **0.0198 TAZ** entering the pool with **0.0196 TAZ** leaving it. The public record does not connect the two. Select **Use this in my defense**, then **Challenge evidence #01**.
6. **02:31** · Open **Case review**. In **What changed**, compare the two verdicts. The last shots revisit the warnings above the send buttons for both emails.

| Result in this case | Original game | Replay |
|---|---|---|
| Defense | Silence | Challenge evidence item 01 |
| Money laundering | Proven · 76% | Not proven · 38% |
| Both fraud counts | Proven · 95% each | Proven · 95% each |
| Conspiracy | Suspected · 50% | Suspected · 50% |
| Sentence | 8 years | 4 years |
| Money left | 0 TAZ | 0.0196 TAZ |

The objection weakens the link between the two payments. Both emails remain in the case file. The percentages and sentences come from the [game's evidence rules](ENGINE.md).

## Check what the demo uses

- The main case uses [recorded Zcash testnet transactions](DATA.md). The story and characters are fictional. The game sends no real payments or emails.
- The player chooses what to disclose to Damir. The browser displays [memo data decrypted in advance](../data/disclosures.json). Hiding the comparison does not revoke access. Anyone with the build can inspect the saved examples.
- The optional **Payment chain** exercise uses fictional records. The film skips it. It has no effect on the verdict.

## Verify the public ledger

This optional check compares the saved public ledger with recorded transaction bytes. It requires no wallet or viewing key. After [installation](../README.md#4-installation), use a clean Linux checkout with Rust, the `wasm32-unknown-unknown` target, and `wasm-bindgen-cli` 0.2.129.

```sh
pnpm wasm
WALLETS_DIR=/dev/null node --test --test-name-pattern='ledger.json' test/game.test.ts
```

The matching test should pass without a skip. It does not verify current chain inclusion or decrypt the memo. For the full test suite, see [verification instructions](QUALITY.md).
