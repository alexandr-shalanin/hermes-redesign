import importlib.util
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest


script = Path(__file__).resolve().parents[1] / "integrations/hermes-scoped-memory/isolate_profiles.py"
spec = importlib.util.spec_from_file_location("isolate_profiles", script)
migration = importlib.util.module_from_spec(spec)
spec.loader.exec_module(migration)


class IsolationTest(unittest.TestCase):
    def test_only_owned_chat_and_agent_memory_is_copied(self):
        with tempfile.TemporaryDirectory() as root:
            home = Path(root)
            homes = {"default": home, "mac": home / "profiles/mac", "mia": home / "profiles/mia"}
            old_path = home / "shared.db"
            for name, profile in homes.items():
                profile.mkdir(parents=True, exist_ok=True)
                (profile / "config.yaml").write_text("")
                (profile / "scoped-memory.json").write_text(json.dumps({"db_path": str(old_path)}))
                with closing(sqlite3.connect(profile / "state.db")) as db, db:
                    db.execute("CREATE TABLE sessions (id TEXT, session_key TEXT)")
                    db.execute("INSERT INTO sessions VALUES (?, ?)", (f"{name}-session", f"{name}-chat"))
            with closing(sqlite3.connect(old_path)) as db, db:
                db.execute("CREATE TABLE entries (rowid INTEGER PRIMARY KEY, scope TEXT, scope_key TEXT, source_session TEXT, content TEXT)")
                db.execute("CREATE VIRTUAL TABLE entries_fts USING fts5(content, content='entries', content_rowid='rowid')")
                db.executemany("INSERT INTO entries(scope,scope_key,source_session,content) VALUES (?,?,?,?)", [
                    ("agent", "default", "mac-session", "mac canary"),
                    ("chat", "mia-chat", "mia-session", "mia canary"),
                    ("chat", "mia-chat", "mac-session", "conflicting owner"),
                    ("chat", "expired-chat", "", "unknown owner"),
                    ("project", "repo", "mia-session", "formerly shared project fact"),
                ])

            migration.migrate(home)
            self.assertEqual(json.loads((home / "scoped-memory.json").read_text())["db_path"], str(old_path))
            migration.migrate(home, apply=True)

            expected = {"default": [], "mac": [("mac canary",)], "mia": [("mia canary",)]}
            for name, profile in homes.items():
                config = json.loads((profile / "scoped-memory.json").read_text())
                self.assertEqual(config["agent_key"], name)
                with closing(sqlite3.connect(config["db_path"])) as db:
                    self.assertEqual(db.execute("SELECT content FROM entries").fetchall(), expected[name])
                    search = db.execute("SELECT content FROM entries_fts WHERE entries_fts MATCH 'canary'").fetchall()
                    self.assertEqual(search, expected[name])
            with closing(sqlite3.connect(old_path)) as db:
                self.assertEqual(db.execute("SELECT count(*) FROM entries").fetchone()[0], 5)


if __name__ == "__main__":
    unittest.main()
