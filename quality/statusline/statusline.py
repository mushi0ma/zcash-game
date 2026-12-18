"""A Codex statusline provider using newline-delimited MCP over stdio."""

import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import sys


URI = "ui://zcash-game-quality/footer"
TOOL = {
    "name": "statusline",
    "title": "Проверки zcash-game",
    "description": "Последний локальный результат pnpm check для текущей копии игры.",
    "inputSchema": {"type": "object", "properties": {}},
    "_meta": {
        "openai/ui": {"entrypoints": [{"type": "statusline", "resourceUri": URI}]}
    },
}
CHECKS = {"calendar": "календарь", "statusline": "statusline", "lint": "статика", "test": "тесты", "build": "сборка", "fv": "FV", "verify": "smoke"}
GAME = Path(__file__).resolve().parents[2]


def git(root, *args):
    return subprocess.check_output(
        ["git", *args], cwd=root, stderr=subprocess.DEVNULL, timeout=1
    )


def fingerprint(root):
    files = git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard")
    names = filter(None, files.decode("utf-8", errors="replace").split("\0"))
    result = hashlib.sha256()
    for name in sorted(names, key=lambda text: text.encode("utf-16-be")):
        path = root / name
        try:
            mode = path.lstat().st_mode
            if stat.S_ISREG(mode):
                with path.open("rb") as infile:
                    content = hashlib.file_digest(infile, "sha256").digest()
            elif stat.S_ISLNK(mode):
                target = os.readlink(os.fsencode(path)).decode("utf-8", errors="replace")
                content = hashlib.sha256(target.encode("utf-8")).digest()
            else:
                continue
        except FileNotFoundError:
            continue
        result.update((name + "\0").encode("utf-8"))
        result.update(content)
    return result.hexdigest()


def is_game(root):
    if not (root / "quality" / "check.mjs").is_file():
        return False
    try:
        package = json.loads((root / "package.json").read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError):
        return False
    return isinstance(package, dict) and package.get("name") == "zcash-game"


def project_for(state):
    thread = state.get("thread", {})
    raw = thread.get("workspace", {}).get("cwd") or thread.get("cwd")
    if not isinstance(raw, str) or not Path(raw).is_absolute():
        return None
    cwd = Path(raw).resolve()
    if cwd.is_relative_to(GAME) or cwd == GAME.parent:
        if is_game(GAME):
            return GAME
    return next((path for path in (cwd, *cwd.parents, cwd / "game") if is_game(path)), None)


def number(value):
    return type(value) is int and value >= 0


def summary(report):
    tests = report.get("tests")
    details = []
    fv = report.get("fv")
    if isinstance(fv, dict) and all(number(fv.get(key)) for key in ("states", "edges")):
        details.append(f"FV {fv['states']}/{fv['edges']}")
        if all(number(fv.get(key)) for key in ("sessionStates", "sessionEdges")):
            details.append(f"сессия {fv['sessionStates']}/{fv['sessionEdges']}")
        if all(number(fv.get(key)) for key in ("boardStates", "boardEdges")):
            details.append(f"доски {fv['boardStates']}/{fv['boardEdges']}")
        if all(number(fv.get(key)) for key in ("pactStates", "pactEdges")):
            details.append(f"обещание {fv['pactStates']}/{fv['pactEdges']}")
    if isinstance(tests, dict) and number(tests.get("passed")) and number(tests.get("skipped")):
        details.append(f"тесты {tests['passed']} ✓, пропущено {tests['skipped']}")
    pending = report.get("calendar")
    if number(pending) and pending:
        details.append(f"Р8 · открыто {pending}")
    source = report.get("source")
    if source in ("recorded", "live"):
        details.append(source)
    return details


def render(state):
    root = project_for(state)
    if root is None:
        return None
    try:
        report = json.loads((root / ".quality" / "report.json").read_text(encoding="utf-8"))
    except FileNotFoundError:
        return "zcash-game · нет проверки"
    except (OSError, UnicodeError, json.JSONDecodeError):
        return "zcash-game · отчёт недоступен"
    if not isinstance(report, dict) or not isinstance(report.get("steps"), dict):
        return "zcash-game · отчёт недоступен"
    try:
        revision = git(root, "rev-parse", "HEAD").decode("ascii").strip()
        branch = git(root, "branch", "--show-current").decode("utf8", errors="replace").strip()
        current = revision == report.get("revision") and fingerprint(root) == report.get("fingerprint")
    except (OSError, subprocess.SubprocessError):
        return "zcash-game · не удалось сверить отчёт"
    label = f"zcash-game@{revision[:7]}"
    if not current:
        return f"{label} {branch} · устарело"
    steps = report["steps"]
    failed = [title for key, title in CHECKS.items() if steps.get(key) == "failed"]
    running = [title for key, title in CHECKS.items() if steps.get(key) == "running"]
    skipped = [title for key, title in CHECKS.items() if steps.get(key) == "skipped"]
    if failed:
        status = f"сбой: {', '.join(failed)}"
    elif running:
        status = f"идёт проверка: {', '.join(running)}"
    elif report.get("complete") is not True or any(steps.get(key) not in ("passed", "skipped") for key in CHECKS):
        status = "проверка не завершена"
    else:
        status = "проверки ✓" if not skipped else f"пропущено: {', '.join(skipped)}"
    fields = [label, status, *summary(report), branch or "HEAD"]
    version = state.get("app", {}).get("cli_version", "").split(".")
    if len(version) < 2 or not all(part.isdecimal() for part in version[:2]) or tuple(map(int, version[:2])) < (0, 176):
        return " · ".join(fields)
    return {
        "type": "row",
        "props": {"gap": 2, "rowGap": 0, "wrap": "wrap"},
        "children": [{"type": "text", "children": [field]} for field in fields],
    }


def respond(method, params):
    if method == "initialize":
        return {
            "protocolVersion": "2025-06-18",
            "capabilities": {"tools": {}, "resources": {}},
            "serverInfo": {"name": "zcash-game-quality", "version": "1.0"},
        }
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": [TOOL]}
    if method == "tools/call":
        if params.get("name") != TOOL["name"]:
            raise ValueError("Unknown tool name")
        return {
            "content": [{"type": "text", "text": f"The statusline resource is {URI}."}]
        }
    if method == "resources/list":
        return {
            "resources": [
                {"name": "footer", "uri": URI, "mimeType": "application/json"}
            ]
        }
    if method == "resources/templates/list":
        return {"resourceTemplates": []}
    if method == "resources/read":
        if params.get("uri") != URI:
            raise ValueError("Unknown resource URI")
        state = params.get("_meta", {}).get("com.openai/codex-statusline-state", {})
        return {
            "contents": [
                {
                    "uri": URI,
                    "mimeType": "application/json",
                    "text": json.dumps(render(state), ensure_ascii=False),
                }
            ]
        }
    raise KeyError(method)


def main():
    for line in sys.stdin.buffer:
        reply = {"jsonrpc": "2.0", "id": None}
        try:
            request = json.loads(line)
            if not isinstance(request, dict) or not isinstance(
                request.get("method"), str
            ):
                reply["error"] = {"code": -32600, "message": "Invalid request"}
            elif "id" not in request:
                continue
            else:
                reply["id"] = request["id"]
                reply["result"] = respond(request["method"], request.get("params", {}))
        except json.JSONDecodeError:
            reply["error"] = {"code": -32700, "message": "Parse error"}
        except KeyError:
            reply["error"] = {"code": -32601, "message": "Method not found"}
        except (TypeError, ValueError, AttributeError):
            reply["error"] = {"code": -32602, "message": "Invalid parameters"}
        print(json.dumps(reply), flush=True)


if __name__ == "__main__":
    main()
