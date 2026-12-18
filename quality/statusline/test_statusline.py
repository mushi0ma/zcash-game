import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


PROVIDER = Path(__file__).with_name("statusline.py")
REQUIRED_CHECKS = ("calendar", "statusline", "lint", "test", "build", "fv", "verify")


class StatuslineTest(unittest.TestCase):
    def setUp(self):
        fixture = tempfile.TemporaryDirectory()
        self.addCleanup(fixture.cleanup)
        self.parent = Path(fixture.name)
        self.root = self.parent / "game"
        self.root.mkdir()
        self.nested = self.root / "quality" / "fv"
        self.nested.mkdir(parents=True)
        self.files = {
            ".gitignore": b".quality/\n",
            "quality/check.mjs": b"",
            "package.json": b'{"name":"zcash-game"}',
            "док.txt": "Текст\n".encode(),
            "\U0001f680.txt": b"Supplementary plane",
        }
        for name, contents in self.files.items():
            (self.root / name).write_bytes(contents)
        self.git("init", "-q")
        self.git("add", ".gitignore", "package.json", "quality/check.mjs")
        self.git("-c", "user.name=Tests", "-c", "user.email=tests@example.invalid", "commit", "-qm", "fixture")
        link = self.root / "\ue000.txt"
        link.symlink_to("док.txt")
        self.files[link.name] = "док.txt".encode()
        self.revision = self.git("rev-parse", "HEAD").strip()
        parts = [name.encode() + b"\0" + hashlib.sha256(self.files[name]).digest()
                 for name in sorted(self.files, key=lambda filename: filename.encode("utf-16-be"))]
        self.digest = hashlib.sha256(b"".join(parts)).hexdigest()
        self.report_path = self.root / ".quality" / "report.json"
        self.report_path.parent.mkdir()
        tools = self.request("tools/list")["tools"]
        [tool] = tools
        self.assertEqual(tool["name"], "statusline")
        [entrypoint] = tool["_meta"]["openai/ui"]["entrypoints"]
        self.assertEqual(entrypoint["type"], "statusline")
        self.uri = entrypoint["resourceUri"]

    def git(self, *args):
        return subprocess.check_output(["git", "-c", "core.hooksPath=/dev/null", *args], cwd=self.root, text=True)

    def request(self, method, params=None):
        payload = {"jsonrpc": "2.0", "id": 7, "method": method, "params": params or {}}
        run = subprocess.run([sys.executable, "-u", PROVIDER], input=json.dumps(payload) + "\n",
                             capture_output=True, text=True, check=True, timeout=5)
        self.assertEqual(run.stderr, "")
        reply = json.loads(run.stdout)
        self.assertEqual(reply["id"], 7)
        self.assertNotIn("error", reply)
        return reply["result"]

    def read_footer(self, cwd=None, direct=False, version=None):
        path = str(self.nested if cwd is None else cwd)
        thread = {"cwd": path} if direct else {"workspace": {"cwd": path}}
        params = {"uri": self.uri, "_meta": {"com.openai/codex-statusline-state": {"thread": thread}}}
        if version:
            params["_meta"]["com.openai/codex-statusline-state"]["app"] = {"cli_version": version}
        [content] = self.request("resources/read", params)["contents"]
        self.assertEqual(content["uri"], self.uri)
        self.assertEqual(content["mimeType"], "application/json")
        return json.loads(content["text"])

    def write_report(self, **changes):
        report = {
            "revision": self.revision,
            "fingerprint": self.digest,
            "source": "recorded",
            "calendar": 2,
            "steps": dict.fromkeys(REQUIRED_CHECKS, "passed"),
            "tests": {"passed": 54, "skipped": 1},
            "fv": {"states": 81, "edges": 109, "sessionStates": 13, "sessionEdges": 92, "boardStates": 56, "boardEdges": 200, "pactStates": 36, "pactEdges": 71},
            "complete": True,
        }
        self.report_path.write_text(json.dumps(report | changes), encoding="utf-8")

    def test_missing_and_outside(self):
        self.assertEqual(self.read_footer(self.root, direct=True), "zcash-game · нет проверки")
        outside = self.parent / "other"
        outside.mkdir()
        self.assertIsNone(self.read_footer(outside))

    def test_pass_shows_counts_and_works_from_parent(self):
        self.write_report()
        footer = self.read_footer(self.parent)
        for fragment in (self.revision[:7], "проверки ✓", "тесты 54 ✓, пропущено 1", "FV 81/109", "сессия 13/92", "Р8 · открыто 2", "recorded"):
            self.assertIn(fragment, footer)
        self.assertEqual(self.read_footer(), footer)
        self.assertEqual(self.read_footer(version="unknown"), footer)
        row = self.read_footer(version="0.176.0")
        self.assertEqual(row["type"], "row")
        self.assertEqual(row["props"]["wrap"], "wrap")
        fields = [item["children"][0] for item in row["children"]]
        self.assertIn("FV 81/109", fields)
        self.assertIn("сессия 13/92", fields)
        self.assertIn("доски 56/200", fields)
        self.assertIn("обещание 36/71", fields)
        self.assertIn("сессия 13/92", "  ".join(fields)[:72])
        self.assertEqual(" · ".join(fields), footer)

    def test_running_failed_skipped_and_partial(self):
        for steps, complete, expected in [
            ({"lint": "passed", "test": "running"}, False, "идёт проверка: тесты"),
            ({"lint": "passed", "test": "failed"}, False, "сбой: тесты"),
            (dict.fromkeys(REQUIRED_CHECKS, "passed") | {"fv": "skipped"}, True, "пропущено: FV"),
            ({"lint": "passed"}, False, "проверка не завершена"),
        ]:
            with self.subTest(expected=expected):
                self.write_report(steps=steps, complete=complete)
                self.assertIn(expected, self.read_footer())

    def test_stale_after_source_or_revision_changes(self):
        self.write_report()
        path = self.root / "quality" / "check.mjs"
        path.write_text("// changed\n", encoding="utf-8")
        self.assertTrue(self.read_footer().endswith("устарело"))
        path.write_bytes(self.files["quality/check.mjs"])
        self.write_report(revision="0" * len(self.revision))
        self.assertTrue(self.read_footer().endswith("устарело"))

    def test_corrupt_report(self):
        self.report_path.write_text("{", encoding="utf-8")
        self.assertEqual(self.read_footer(), "zcash-game · отчёт недоступен")


if __name__ == "__main__":
    unittest.main()
