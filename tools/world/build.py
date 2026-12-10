#!/usr/bin/env python3
"""Сценарий -> настоящие транзакции testnet -> данные для игры.

  build.py check    проверить scenario.json, ничего не отправляя
  build.py run      выполнить недостающие шаги (готовые пропускаются, можно прерывать)
  build.py export   собрать data/ledger.json, data/raw.json, data/cast.json и data/disclosures.json

Шаги с одним batch уходят вместе и ждут блока вместе. Следующий batch стартует, когда предыдущие в блоке.
Адрес не должен платить дважды в одном batch: сдача появится только после блока.
"""
import json, subprocess, sys, time
from itertools import groupby
import zec

DATA = zec.ROOT / "data"
TXIDS = DATA / "txids.json"


def load(p, default):
    return json.loads(p.read_text()) if p.exists() else default


def save(p, v, **kw):
    p.write_text(json.dumps(v, ensure_ascii=False, **kw) + "\n")


def ledger(*a):
    p = subprocess.run([zec.LEDGER, *a], capture_output=True, text=True)
    if p.returncode:
        sys.exit(p.stderr)
    return json.loads(p.stdout)


def check():
    steps, seen, busy = load(DATA / "scenario.json", []), set(), set()
    for s in steps:
        assert s["id"] not in seen, f"повтор id {s['id']}"
        seen.add(s["id"])
        assert len(s.get("memo", "").encode()) <= 512, f"{s['id']}: memo длиннее 512 байт"
        assert s.get("hidden") or ("storyTime" in s and s.get("when")), f"{s['id']}: нужны storyTime и when"
        to = s.get("to", [])
        for name in s["from"].split("+") + [t.split("=")[0] for t in (to if isinstance(to, list) else [to])]:
            zec.target(name)
        if s["kind"] == "tsend":
            for a in s["from"].split("+"):
                assert (a, s["batch"]) not in busy, f"{s['id']}: {a} платит дважды в batch {s['batch']}"
                busy.add((a, s["batch"]))
    return sorted(steps, key=lambda s: s["batch"])


def send(s):
    k = s["kind"]
    if k == "fund":
        return zec.fund(s["from"], *s["to"])
    if k == "shield":
        return zec.shield(s["from"])
    if k == "tsend":
        return zec.tsend(s["from"], s["to"], s["taz"])
    return zec.send(s["from"], s["to"], s["taz"], s.get("memo"))


def patient(s):
    """Сдача и новые монеты становятся доступны через 1-3 блока, поэтому нехватку средств пережидаем."""
    for _ in range(25):
        try:
            return send(s)
        except SystemExit as e:
            if not any(w in str(e).lower() for w in ("insufficient", "не хватает")):
                raise
            time.sleep(30)
    sys.exit(f"{s['id']}: монеты так и не появились")


def run():
    steps, done = check(), load(TXIDS, {})
    for batch, group in groupby(steps, key=lambda s: s["batch"]):
        group = list(group)
        for s in group:
            if s["id"] not in done:
                # записываем сразу: при сбое шаг не должен уйти в сеть дважды
                done[s["id"]] = patient(s)
                save(TXIDS, done, indent=2)
        print(f"batch {batch}:", *(f"{s['id']}@{zec.wait(done[s['id']])}" for s in group), flush=True)


def export():
    txids = load(TXIDS, {})
    ids = [txids[s["id"]] for s in load(DATA / "scenario.json", []) if s["id"] in txids and not s.get("hidden")]
    save(DATA / "ledger.json", ledger("public", *ids), indent=1)
    save(DATA / "raw.json", ledger("raw", *ids), indent=0)
    save(DATA / "cast.json", {n: {"taddrs": a["taddrs"], "shielded": a["orchard"]} for n, a in zec.acc().items()}, indent=2)
    # Готовая расшифровка на случай, если самого ключа под рукой нет. Ключи в data/ не попадают.
    keys = {"full": "player_main.ufvk", "incoming": "player_main.uivk"}
    save(DATA / "disclosures.json", {k: ledger("reveal", str(zec.W / "keys" / f), *ids) for k, f in keys.items()}, indent=1)
    print(f"транзакций: {len(ids)}")


if __name__ == "__main__":
    cmds = {"check": lambda: print("шагов:", len(check())), "run": run, "export": export}
    cmds.get(sys.argv[1] if len(sys.argv) > 1 else "", lambda: sys.exit(__doc__))()
