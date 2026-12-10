//! ledger: два взгляда на одну и ту же транзакцию Zcash testnet.
//!
//!   ledger public <txid>...              что видит любой наблюдатель
//!   ledger raw <txid>...                 сырые байты: их расшифровывает браузер
//!   ledger reveal <key-file> <txid>...   что дополнительно видит владелец viewing key
//!   ledger utxos <t-адрес>               непотраченные прозрачные монеты
//!
//! Результат печатается в stdout как JSON. Ключи трат этому инструменту не нужны.

use std::collections::HashMap;

use anyhow::{Context, Result, anyhow, bail};
use serde::Serialize;
use tonic::transport::{Channel, ClientTlsConfig};
use zcash_client_backend::proto::service::{
    BlockId, GetAddressUtxosArg, TxFilter, compact_tx_streamer_client::CompactTxStreamerClient,
};
use reveal::{RawTx, Shielded, TOut};
use zcash_keys::encoding::AddressCodec;
use zcash_primitives::transaction::Transaction;
use zcash_protocol::{
    TxId,
    consensus::{BlockHeight, BranchId, TEST_NETWORK},
    value::Zatoshis,
};

const SERVER: &str = "https://testnet.zec.rocks:443";
type Client = CompactTxStreamerClient<Channel>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TIn {
    prev_txid: String,
    prev_index: u32,
    address: Option<String>,
    value: u64,
}
#[derive(Serialize)]
struct PublicTx {
    txid: String,
    height: Option<u32>,
    time: Option<u32>,
    fee: Option<u64>,
    vin: Vec<TIn>,
    vout: Vec<TOut>,
    shielded: Vec<Shielded>,
}
#[tokio::main]
async fn main() -> Result<()> {
    // В графе зависимостей два криптопровайдера, поэтому rustls просит выбрать явно.
    let _ = rustls::crypto::ring::default_provider().install_default();
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("public") if args.len() > 1 => {
            let mut client = connect().await?;
            let mut out = vec![];
            for id in &args[1..] {
                out.push(public(&mut client, id).await.with_context(|| id.clone())?);
            }
            println!("{}", serde_json::to_string_pretty(&out)?);
        }
        Some("raw") if args.len() > 1 => {
            let mut client = connect().await?;
            println!("{}", serde_json::to_string_pretty(&raw(&mut client, &args[1..]).await?)?);
        }
        Some("reveal") if args.len() > 2 => {
            let key = std::fs::read_to_string(&args[1]).context("файл с viewing key")?;
            let mut client = connect().await?;
            let txs = raw(&mut client, &args[2..]).await?;
            println!("{}", serde_json::to_string_pretty(&reveal::disclose(&key, &txs)?)?);
        }
        Some("utxos") if args.len() == 2 => {
            let mut client = connect().await?;
            let list = client
                .get_address_utxos(GetAddressUtxosArg { addresses: vec![args[1].clone()], start_height: 0, max_entries: 0 })
                .await?
                .into_inner()
                .address_utxos;
            let mut out = vec![];
            for u in list {
                let id: [u8; 32] = u.txid.try_into().map_err(|_| anyhow!("txid"))?;
                out.push(serde_json::json!({
                    "txid": TxId::from_bytes(id).to_string(), "index": u.index, "value": u.value_zat, "height": u.height,
                }));
            }
            println!("{}", serde_json::to_string_pretty(&out)?);
        }
        _ => bail!("ledger public|raw <txid>... | ledger reveal <key-file> <txid>... | ledger utxos <t-адрес>"),
    }
    Ok(())
}

async fn connect() -> Result<Client> {
    let tls = ClientTlsConfig::new().with_webpki_roots();
    let ch = Channel::from_static(SERVER).tls_config(tls)?.connect().await?;
    Ok(CompactTxStreamerClient::new(ch))
}

fn parse_txid(s: &str) -> Result<TxId> {
    let mut b: [u8; 32] = hex::decode(s)?.try_into().map_err(|_| anyhow!("txid: нужно 32 байта"))?;
    b.reverse();
    Ok(TxId::from_bytes(b))
}

async fn fetch(client: &mut Client, id: TxId) -> Result<(Transaction, Option<u32>)> {
    let raw = client
        .get_transaction(TxFilter { block: None, index: 0, hash: id.as_ref().to_vec() })
        .await?
        .into_inner();
    // 0 и u64::MAX означают «ещё не в блоке» или «вне основной цепи».
    let height = u32::try_from(raw.height).ok().filter(|h| *h > 0);
    let tip = match height {
        Some(h) => h,
        None => client.get_latest_block(zcash_client_backend::proto::service::ChainSpec {}).await?.into_inner().height as u32 + 1,
    };
    let branch = BranchId::for_height(&TEST_NETWORK, BlockHeight::from_u32(tip));
    Ok((Transaction::read(&raw.data[..], branch)?, height))
}

async fn raw(client: &mut Client, ids: &[String]) -> Result<Vec<RawTx>> {
    let mut out = vec![];
    for id in ids {
        let (tx, height) = fetch(client, parse_txid(id)?).await?;
        let mut data = vec![];
        tx.write(&mut data)?;
        out.push(RawTx { height: height.with_context(|| format!("{id} ещё не в блоке"))?, hex: hex::encode(data) });
    }
    Ok(out)
}

async fn public(client: &mut Client, id: &str) -> Result<PublicTx> {
    let (tx, height) = fetch(client, parse_txid(id)?).await?;
    let time = match height {
        Some(h) => Some(client.get_block(BlockId { height: h.into(), hash: vec![] }).await?.into_inner().time),
        None => None,
    };
    let seen = reveal::look(&tx);
    let mut vin = vec![];
    let mut prevouts: HashMap<(TxId, u32), Zatoshis> = HashMap::new();
    for i in seen.vin {
        let id = parse_txid(&i.prev_txid)?;
        let (prev, _) = fetch(client, id).await?;
        let o = prev
            .transparent_bundle()
            .and_then(|b| b.vout.get(i.prev_index as usize))
            .ok_or_else(|| anyhow!("не найден вход {}:{}", i.prev_txid, i.prev_index))?;
        prevouts.insert((id, i.prev_index), o.value());
        vin.push(TIn {
            prev_txid: i.prev_txid,
            prev_index: i.prev_index,
            address: o.recipient_address().map(|a| a.encode(&TEST_NETWORK)),
            value: o.value().into_u64(),
        });
    }
    let fee = tx
        .fee_paid(|p| Ok::<_, zcash_protocol::value::BalanceError>(prevouts.get(&(*p.txid(), p.n())).copied()))
        .map_err(|e| anyhow!("комиссия: {e:?}"))?
        .map(|z| z.into_u64());
    Ok(PublicTx { txid: seen.txid, height, time, fee, vin, vout: seen.vout, shielded: seen.shielded })
}
