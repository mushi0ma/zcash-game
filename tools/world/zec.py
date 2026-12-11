#!/usr/bin/env python3
"""Переводы между персонажами игры в Zcash testnet (обёртка над zcash-devtool).

  zec.py account <имя>...                       завести счета и обновить accounts.json
  zec.py balances                               балансы в TAZ
  zec.py fund  <от> <кому=TAZ>...               один перевод многим (пополнения)
  zec.py send  <от> <кому> <TAZ> [memo]         из shielded-счёта (z→z или z→t)
  zec.py tsend <от[+от]> <кому> <TAZ|all>       с прозрачных адресов, сдача на первый (t→t)
  zec.py shield <адрес[+адрес]>                 спрятать все прозрачные монеты адресов (t→z)
  zec.py wait <txid>                            дождаться блока

Имена: "accomplice" это shielded-адрес, "accomplice:t" прозрачный, "player_main:t2" второй прозрачный.
Каталог кошелька лежит ВНЕ репозитория: $WALLETS_DIR или папка wallets рядом с game.
Новый кошелёк (W это этот каталог), первый счёт обязательно treasury:
  mkdir -m 700 W && zcash-devtool wallet -w W/world init --name treasury -i W/identity.age.txt -n test
"""
import json, os, re, sqlite3, subprocess, sys, time, uuid
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
W = Path(os.environ.get("WALLETS_DIR", ROOT.parent / "wallets"))
DEV = os.environ.get("ZCASH_DEVTOOL", str(ROOT.parent / "zcash-devtool/target/release/zcash-devtool"))
LEDGER = str(ROOT / "tools/ledger/target/release/ledger")
WORLD, IDENT = str(W / "world"), str(W / "identity.age.txt")
TXID = re.compile(r"^[0-9a-f]{64}$", re.M)


def run(*a, inp=None):
    p = subprocess.run([DEV, *a], input=inp, capture_output=True, env={**os.environ, "RUST_LOG": "error"})
    if p.returncode:
        sys.exit(f"devtool {a[0]} {a[1] if len(a) > 1 else ''}: {p.stderr.decode()[-800:]}")
    return p.stdout


def acc():
    f = W / "accounts.json"
    return json.loads(f.read_text()) if f.exists() else {}  # в новой папке счетов ещё нет


def private(f, text):
    """Записать файл с ключами так, чтобы читал его только владелец."""
    f.touch(0o600)
    f.chmod(0o600)  # touch не меняет права, если файл уже был
    f.write_text(text)


def zat(taz):
    return int(Decimal(taz) * 10**8)


def sync():
    run("wallet", "-w", WORLD, "sync")


def db(q, *a):
    c = sqlite3.connect(f"file:{WORLD}/data.sqlite?mode=ro", uri=True)
    return c.execute(q, a).fetchall()


def txid_of(out):
    m = TXID.findall(out.decode())
    if not m:
        sys.exit(f"нет txid в ответе: {out.decode()[-400:]}")
    return m[-1]


def target(name):
    n, _, kind = name.partition(":")
    a = acc()[n]
    return a["taddrs"][int(kind[1:] or 1) - 1] if kind else a["ua"]


def account(*names):
    for n in names:
        if n not in acc():
            run("wallet", "-w", WORLD, "generate-account", "-i", IDENT, "--name", n)
    out = {}
    for block in re.split(r"(?m)^Account ", run("wallet", "-w", WORLD, "list-accounts").decode())[1:]:
        u = block.split()[0]
        ua = re.search(r"utest1\w+", run("wallet", "-w", WORLD, "list-addresses", u).decode())[0]
        z = run("wallet", "-w", WORLD, "list-addresses", u, "--receiver", "orchard").decode()
        ts = db("select cached_transparent_receiver_address from addresses ad join accounts a on a.id=ad.account_id "
                "where a.uuid=? and key_scope=0 and exposed_at_height is not null "
                "and cached_transparent_receiver_address is not null order by transparent_child_index",
                uuid.UUID(u).bytes)
        out[re.search(r"Name: (\S+)", block)[1]] = {
            "uuid": u, "index": int(re.search(r"Account index: (\d+)", block)[1]), "ua": ua,
            "orchard": re.search(r"utest1\w+", z)[0], "taddrs": [t for t, in ts],
            "ufvk": re.search(r"UFVK: (\S+)", block)[1], "uivk": re.search(r"UIVK: (\S+)", block)[1]}
    private(W / "accounts.json", json.dumps(out, indent=1))
    (W / "keys").mkdir(mode=0o700, exist_ok=True)
    for n, v in out.items():
        for kind in ("ufvk", "uivk"):
            private(W / "keys" / f"{n}.{kind}", v[kind])


def fund(src, *pairs):
    sync()
    q = []
    for i, p in enumerate(pairs):
        to, taz = p.split("=")
        dot = f".{i}" if i else ""
        q += [f"address{dot}={target(to)}", f"amount{dot}={Decimal(taz).normalize():f}"]
    return txid_of(run("wallet", "-w", WORLD, "pay", "-i", IDENT, "--disable-confirmation",
                       "--payment-uri", "zcash:?" + "&".join(q), acc()[src]["uuid"]))


def send(src, dst, taz, memo=None):
    sync()
    a = ["wallet", "-w", WORLD, "send", "-i", IDENT, "--min-confirmations", "1",
         "--address", target(dst), "--value", str(zat(taz))]
    if memo:
        a += ["--memo", memo]
    return txid_of(run(*a, acc()[src]["uuid"]))


def shield(srcs):
    sync()
    srcs = srcs.split("+")
    flags = [x for s in srcs for x in ("--address", target(s))]
    return txid_of(run("wallet", "-w", WORLD, "shield", "-i", IDENT, *flags, acc()[srcs[0].split(":")[0]]["uuid"]))


def tkey(name):
    """(путь BIP44, публичный ключ hex) прозрачного адреса персонажа."""
    (idx,), = db("select transparent_child_index from addresses where cached_transparent_receiver_address=? "
                 "and key_scope=0 and exposed_at_height is not null", target(name))
    path = f"m/44'/1'/{acc()[name.split(':')[0]]['index']}'/0/{idx}"
    out = run("wallet", "-w", WORLD, "derive-path", "-i", IDENT, "transparent", path).decode()
    return path, re.search(r"Public key: ([0-9a-f]{66})", out)[1]


def fee(coins):
    """Комиссия перевода t→t с двумя выходами (ZIP 317)."""
    return 5_000 * max(2, coins)


def tsend(src, dst, taz):
    sync()
    srcs = src.split("+")
    keys = [tkey(s) for s in srcs]
    # Список монет берём из сети: таблица кошелька не знает о тратах, сделанных через PCZT.
    coins, total = [], 0
    everything = taz == "all" or len(srcs) > 1  # несколько адресов: тратим всё, чтобы входы точно смешались
    for s, (_, pub) in zip(srcs, keys):
        for txid, n, val in utxos(target(s)):
            # запас сверх комиссии, чтобы сдача не вышла пылью
            if not everything and total >= zat(taz) + fee(len(coins)) + 10_000:
                break
            coins.append({"txid": txid, "out_index": n, "pubkey": pub})
            total += val
    value = total - fee(len(coins)) if taz == "all" else zat(taz)
    if value <= 0 or total < value + fee(len(coins)):
        sys.exit(f"{src}: не хватает прозрачных монет ({total})")
    req = f"zcash:{target(dst)}?amount={Decimal(value) / 10**8:f}"
    p = run("pczt", "-w", WORLD, "pay-manual", "--coins", json.dumps(coins),
            "--payment-request", req, "--change-address", target(srcs[0]))
    for path, _ in keys:
        p = run("pczt", "-w", WORLD, "update-with-derivation", "-i", IDENT, "transparent", path, inp=p)
    p = run("pczt", "-w", WORLD, "sign", "-i", IDENT, inp=p)
    return txid_of(run("pczt", "-w", WORLD, "send-without-storing", inp=p))


def utxos(taddr):
    out = subprocess.run([LEDGER, "utxos", taddr], capture_output=True, text=True)
    if out.returncode:
        sys.exit(out.stderr)
    return [(u["txid"], u["index"], u["value"]) for u in json.loads(out.stdout)]


def wait(txid, limit=1200):
    end = time.time() + limit
    while time.time() < end:
        out = subprocess.run([LEDGER, "public", txid], capture_output=True, text=True)
        if out.returncode == 0 and json.loads(out.stdout)[0]["height"]:
            return json.loads(out.stdout)[0]["height"]
        time.sleep(15)
    sys.exit(f"{txid}: не попала в блок за {limit} с")


def balances():
    sync()
    rows = dict(db("""select a.name, sum(o.value) from v_received_outputs o join accounts a on a.id=o.account_id
        left join v_received_output_spends s on s.pool=o.pool and s.received_output_id=o.id_within_pool_table
        where s.transaction_id is null and o.pool!=0 group by a.name"""))
    for n, v in sorted(acc().items(), key=lambda x: x[1]["index"]):
        t = "  ".join(f"{sum(u[2] for u in utxos(a))/1e8:.8f}" for a in v["taddrs"])
        print(f"{n:18} shielded {rows.get(n, 0)/1e8:.8f}   прозрачно {t}")


if __name__ == "__main__":
    cmds = {"account": account, "fund": fund, "send": send, "tsend": tsend, "shield": shield, "wait": wait, "balances": balances}
    if len(sys.argv) < 2 or sys.argv[1] not in cmds:
        sys.exit(__doc__)
    r = cmds[sys.argv[1]](*sys.argv[2:])
    if r is not None:
        print(r)
