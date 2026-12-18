"""Split shared scoped memory into private profile stores on the Hermes host."""

import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import sqlite3
import tempfile


def read_config(path):
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}


def read_only(path):
    return sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)


def profile_homes(home):
    profiles = home / "profiles"
    return {
        "default": home,
        **{p.name: p for p in sorted(profiles.glob("*")) if (p / "config.yaml").is_file()},
    }


def known_sessions(homes):
    owners = defaultdict(set)
    keys = defaultdict(set)
    for name, home in homes.items():
        path = home / "state.db"
        if not path.is_file():
            continue
        with closing(read_only(path)) as db:
            for session, key in db.execute("SELECT id, session_key FROM sessions"):
                owners[session].add(name)
                if key:
                    keys[key].add(name)
    return owners, keys


def owned_records(db, profiles, owners, keys):
    records = defaultdict(list)
    for row in db.execute("SELECT * FROM entries"):
        scope, key = row["scope"], row["scope_key"]
        provenance = owners.get(row["source_session"], set())
        if scope == "project":
            # Shared entries can be merged across profiles under the same key.
            continue
        if scope == "chat":
            conversation = owners.get(key, set()) | keys.get(key, set())
            if (provenance and conversation and provenance != conversation) or len(provenance | conversation) != 1:
                continue
            name = next(iter(provenance | conversation))
        else:
            if scope != "agent" or len(provenance) != 1:
                continue
            name = next(iter(provenance))
            if key not in (name, "default" if name == "mac" else name):
                continue
        if name in profiles:
            records[name].append(row)
    return records


def write_private_store(source, target, records):
    schema = source.execute(
        "SELECT sql FROM sqlite_master WHERE name IN ('entries','entries_scope','counters','projects','deleted_sessions','entries_fts')"
        " ORDER BY CASE type WHEN 'table' THEN 0 ELSE 1 END"
    ).fetchall()
    target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with closing(sqlite3.connect(target)) as db, db:
        target.chmod(0o600)
        for (statement,) in schema:
            db.execute(statement)
        if records:
            columns = records[0].keys()
            marks = ",".join("?" for _ in columns)
            db.executemany(f"INSERT INTO entries ({','.join(columns)}) VALUES ({marks})", records)
        if db.execute("SELECT 1 FROM sqlite_master WHERE name='entries_fts'").fetchone():
            db.execute("INSERT INTO entries_fts(entries_fts) VALUES ('rebuild')")
        if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise RuntimeError(f"Integrity check failed: {target}")


def replace_config(path, value):
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as handle:
        temp = Path(handle.name)
        try:
            json.dump(value, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def migrate(home, apply=False):
    homes = profile_homes(home)
    owners, keys = known_sessions(homes)
    groups = defaultdict(list)
    for name, profile in homes.items():
        config = read_config(profile / "scoped-memory.json")
        db = Path(config.get("db_path") or profile / "scoped-memory/memory.db").expanduser().resolve()
        groups[db].append(name)
    shared = {path: names for path, names in groups.items() if len(names) > 1}
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    for source_path, profiles in shared.items():
        with closing(read_only(source_path)) as source, closing(sqlite3.connect(":memory:")) as snapshot:
            source.backup(snapshot)
            snapshot.row_factory = sqlite3.Row
            records = owned_records(snapshot, profiles, owners, keys)
            total = snapshot.execute("SELECT count(*) FROM entries").fetchone()[0]
            print("Profiles:", ", ".join(profiles))
            for name in profiles:
                print(name, dict(Counter(record["scope"] for record in records[name])))
            print("Old records kept only in the original shared store:", total - sum(map(len, records.values())))
            if not apply:
                continue

            targets = {name: homes[name] / "private-scoped-memory" / stamp / "memory.db" for name in profiles}
            backup = home / "scoped-memory" / f"profile-config-backup-{stamp}-{profiles[0]}"
            if any(path.exists() for path in targets.values()) or backup.exists():
                raise RuntimeError("The destination or config backup already exists.")
            backup.mkdir(parents=True, mode=0o700)
            original = {}
            changed = []
            for name, target in targets.items():
                write_private_store(snapshot, target, records[name])
                config_path = homes[name] / "scoped-memory.json"
                original[name] = read_config(config_path)
                if config_path.is_file():
                    shutil.copyfile(config_path, backup / f"{name}.json")
                    (backup / f"{name}.json").chmod(0o600)
            try:
                for name, target in targets.items():
                    replace_config(homes[name] / "scoped-memory.json", {
                        **original[name],
                        "db_path": str(target),
                        "vault_path": str(target.parent / "vault"),
                        "agent_key": name,
                    })
                    changed.append(name)
            except Exception:
                for name in reversed(changed):
                    path = homes[name] / "scoped-memory.json"
                    if (backup / f"{name}.json").exists():
                        replace_config(path, original[name])
                    else:
                        path.unlink(missing_ok=True)
                raise
            print("Configuration backup:", backup)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--home", type=Path, default=Path.home() / ".hermes")
    parser.add_argument("--apply", action="store_true", help="Write private stores and switch profile configuration")
    args = parser.parse_args()
    migrate(args.home.expanduser().resolve(), apply=args.apply)
