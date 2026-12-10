//! Расшифровка операций viewing key. Одна и та же для консоли и для браузера (WASM).
//!
//! Принимает два вида ключей Zcash testnet:
//!   uviewtest1…  полный: входящие, исходящие, сдача, все прозрачные адреса
//!   uivktest1…   только входящие: что пришло на внешние адреса, и сами эти адреса
//!
//! Ключ никуда не передаётся. Пул Sapling не поддержан: в игре его нет.

use anyhow::{Result, anyhow};
use orchard::{
    keys::{IncomingViewingKey, OutgoingViewingKey, PreparedIncomingViewingKey},
    note_encryption::{DomainVersion, IronwoodVersion, NoteEncryptionDomain, OrchardVersion},
};
use serde::{Deserialize, Serialize};
use transparent::keys::NonHardenedChildIndex;
use zcash_keys::{
    address::UnifiedAddress,
    encoding::AddressCodec,
    keys::{UnifiedFullViewingKey, UnifiedIncomingViewingKey},
};
use zcash_note_encryption::{try_note_decryption, try_output_recovery_with_ovk};
use zcash_primitives::transaction::Transaction;
use zcash_protocol::{
    consensus::{BlockHeight, BranchId, TEST_NETWORK},
    memo::{Memo, MemoBytes},
    value::ZatBalance,
};
use zip32::Scope;

/// Сколько прозрачных адресов счёта выводить из ключа.
const TADDRS: u32 = 20;

/// Транзакция, как она лежит в сети.
#[derive(Clone, Serialize, Deserialize)]
pub struct RawTx {
    pub height: u32,
    pub hex: String,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Disclosure {
    pub transparent_addresses: Vec<String>,
    pub txs: Vec<Revealed>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Revealed {
    pub txid: String,
    pub notes: Vec<Note>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Note {
    pub pool: &'static str,
    pub index: usize,
    /// incoming: пришло на счёт, outgoing: ушло со счёта, internal: сдача
    pub direction: &'static str,
    pub value: u64,
    pub recipient: Option<String>,
    pub memo: Option<String>,
}

/// Что видно в транзакции без всякого ключа.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Seen {
    pub txid: String,
    pub vin: Vec<TIn>,
    pub vout: Vec<TOut>,
    pub shielded: Vec<Shielded>,
}

/// Вход ссылается на чужой выход. Адреса и суммы в самой транзакции нет.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TIn {
    pub prev_txid: String,
    pub prev_index: u32,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct TOut {
    pub index: usize,
    pub address: Option<String>,
    pub value: u64,
}

/// Всё, что публично известно о закрытой части транзакции.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Shielded {
    pub pool: &'static str,
    /// Количество «действий». Оно дополняется фиктивными, поэтому не равно числу получателей.
    pub actions: usize,
    /// Чистый поток ИЗ пула (+) или В пул (-), в zatoshi. Это открытое поле.
    pub value_balance: i64,
}

pub fn look(tx: &Transaction) -> Seen {
    let t = tx.transparent_bundle();
    let mut shielded = vec![];
    if let Some(b) = tx.sapling_bundle() {
        let actions = b.shielded_spends().len().max(b.shielded_outputs().len());
        shielded.push(Shielded { pool: "sapling", actions, value_balance: (*b.value_balance()).into() });
    }
    for (pool, b) in [("orchard", tx.orchard_bundle()), ("ironwood", tx.ironwood_bundle())] {
        if let Some(b) = b {
            shielded.push(Shielded { pool, actions: b.actions().len(), value_balance: (*b.value_balance()).into() });
        }
    }
    Seen {
        txid: tx.txid().to_string(),
        vin: t
            .filter(|b| !b.is_coinbase())
            .map(|b| b.vin.iter().map(|i| i.prevout()).map(|p| TIn { prev_txid: p.txid().to_string(), prev_index: p.n() }).collect())
            .unwrap_or_default(),
        vout: t
            .map(|b| {
                let out = |(index, o): (usize, &transparent::bundle::TxOut)| TOut {
                    index,
                    address: o.recipient_address().map(|a| a.encode(&TEST_NETWORK)),
                    value: o.value().into_u64(),
                };
                b.vout.iter().enumerate().map(out).collect()
            })
            .unwrap_or_default(),
        shielded,
    }
}

struct Keys {
    external: Option<PreparedIncomingViewingKey>,
    internal: Option<PreparedIncomingViewingKey>,
    outgoing: Vec<OutgoingViewingKey>,
    taddrs: Vec<String>,
}

impl Keys {
    fn parse(s: &str) -> Result<Self> {
        let prepared = |k: IncomingViewingKey| PreparedIncomingViewingKey::new(&k);
        if let Ok(k) = UnifiedFullViewingKey::decode(&TEST_NETWORK, s) {
            let mut taddrs = vec![];
            if let Some(t) = k.p2pkh() {
                taddrs = first_addresses(&t.derive_external_ivk()?)?;
                taddrs.extend(first_addresses(&t.derive_internal_ivk()?)?);
            }
            let o = k.orchard();
            return Ok(Keys {
                external: o.map(|f| prepared(f.to_ivk(Scope::External))),
                internal: o.map(|f| prepared(f.to_ivk(Scope::Internal))),
                outgoing: o.map(|f| vec![f.to_ovk(Scope::External), f.to_ovk(Scope::Internal)]).unwrap_or_default(),
                taddrs,
            });
        }
        let k = UnifiedIncomingViewingKey::decode(&TEST_NETWORK, s)
            .map_err(|e| anyhow!("это не viewing key testnet: {e}"))?;
        Ok(Keys {
            external: k.orchard().clone().map(prepared),
            internal: None,
            outgoing: vec![],
            taddrs: match k.p2pkh() {
                Some(t) => first_addresses(t)?,
                None => vec![],
            },
        })
    }
}

fn first_addresses(k: &impl transparent::keys::IncomingViewingKey) -> Result<Vec<String>> {
    (0..TADDRS)
        .map(|i| {
            let i = NonHardenedChildIndex::from_index(i).expect("малый индекс");
            Ok(k.derive_address(i)?.encode(&TEST_NETWORK))
        })
        .collect()
}

pub fn parse_tx(raw: &RawTx) -> Result<Transaction> {
    let branch = BranchId::for_height(&TEST_NETWORK, BlockHeight::from_u32(raw.height));
    Ok(Transaction::read(&hex::decode(&raw.hex)?[..], branch)?)
}

/// Всё, что ключ открывает в этих транзакциях. Чужие операции дают пустой список.
pub fn disclose(key: &str, txs: &[RawTx]) -> Result<Disclosure> {
    let keys = Keys::parse(key.trim())?;
    let mut out = vec![];
    for raw in txs {
        let tx = parse_tx(raw)?;
        let mut notes = vec![];
        if let Some(b) = tx.orchard_bundle() {
            scan::<OrchardVersion>(&keys, b, "orchard", &mut notes);
        }
        if let Some(b) = tx.ironwood_bundle() {
            scan::<IronwoodVersion>(&keys, b, "ironwood", &mut notes);
        }
        out.push(Revealed { txid: tx.txid().to_string(), notes });
    }
    Ok(Disclosure { transparent_addresses: keys.taddrs, txs: out })
}

fn scan<V: DomainVersion>(
    keys: &Keys,
    bundle: &orchard::bundle::Bundle<orchard::bundle::Authorized, ZatBalance>,
    pool: &'static str,
    notes: &mut Vec<Note>,
) {
    for (index, action) in bundle.actions().iter().enumerate() {
        let domain = NoteEncryptionDomain::<V>::for_action(action);
        let with = |k: &Option<PreparedIncomingViewingKey>, d| {
            k.as_ref().and_then(|k| try_note_decryption(&domain, k, action)).map(|r| (r, d))
        };
        let found = with(&keys.external, "incoming").or_else(|| with(&keys.internal, "internal")).or_else(|| {
            keys.outgoing
                .iter()
                .find_map(|k| {
                    try_output_recovery_with_ovk(&domain, k, action, action.cv_net(), &action.encrypted_note().out_ciphertext)
                })
                .map(|r| (r, "outgoing"))
        });
        if let Some(((note, to, memo), direction)) = found {
            notes.push(Note {
                pool,
                index,
                direction,
                value: note.value().inner(),
                recipient: UnifiedAddress::from_receivers(Some(to), None, None, None, None).map(|a| a.encode(&TEST_NETWORK)),
                memo: match MemoBytes::from_bytes(&memo).ok().and_then(|m| Memo::try_from(m).ok()) {
                    Some(Memo::Text(t)) => Some(t.to_string()),
                    _ => None,
                },
            });
        }
    }
}

/// Вход и выход JSON: `[{height, hex}]` -> `Disclosure`.
#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen(js_name = disclose)]
pub fn disclose_js(key: &str, txs: &str) -> Result<String, wasm_bindgen::JsError> {
    let run = || -> Result<String> { Ok(serde_json::to_string(&disclose(key, &serde_json::from_str::<Vec<RawTx>>(txs)?)?)?) };
    run().map_err(|e| wasm_bindgen::JsError::new(&format!("{e:#}")))
}

/// Публичная часть тех же транзакций, разобранная из байтов: `[{height, hex}]` -> `[Seen]`.
#[cfg(target_arch = "wasm32")]
#[wasm_bindgen::prelude::wasm_bindgen(js_name = look)]
pub fn look_js(txs: &str) -> Result<String, wasm_bindgen::JsError> {
    let run = || -> Result<String> {
        let seen = serde_json::from_str::<Vec<RawTx>>(txs)?.iter().map(|t| Ok(look(&parse_tx(t)?))).collect::<Result<Vec<_>>>()?;
        Ok(serde_json::to_string(&seen)?)
    };
    run().map_err(|e| wasm_bindgen::JsError::new(&format!("{e:#}")))
}
