"""
Scoped memory provider for Hermes Agent.

Adds project-, chat- and agent-scoped memory on top of the built-in
MEMORY.md / USER.md store and the session_search tool:

  chat    short working state for one conversation
  project durable facts, decisions and conventions for one git/cwd workspace
  agent   long-lived insights and preferences for one Hermes profile

Storage:
  $HERMES_HOME/scoped-memory/memory.db       SQLite + FTS5
  $HERMES_HOME/second-brain/                 Markdown mirror (Obsidian-friendly)

Extraction runs asynchronously through the auxiliary model configured in
`auxiliary.memory_extraction` (a free model by default), with a cheap fallback.
The built-in memory provider stays active; this plugin only adds scoped layers.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import shutil
import sqlite3
import subprocess
import threading
import time
from pathlib import Path
from typing import Any, Iterable

from agent.memory_provider import MemoryProvider, spawn_context_thread

try:
    from hermes_constants import get_hermes_home
except Exception:  # pragma: no cover - very old checkout
    get_hermes_home = None

LOG = logging.getLogger("plugins.memory.scoped_memory")

SCOPES = ("chat", "project", "agent")
KINDS = ("state", "todo", "fact", "preference", "decision", "convention", "pitfall", "insight")

DEFAULT_CONFIG: dict[str, Any] = {
    "extraction_provider": "custom:opencode-console",
    "extraction_model": "opencode-go/deepseek-v4.1-flash",
    "fallback_model": "opencode-go/deepseek-v4.1-flash",
    "reasoning_effort": "low",
    "extract_every_turns": 5,
    "prefetch_char_budget": 2800,
    "vault_path": "",
    "db_path": "",
    "agent_key": "",
    "max_tokens": 700,
    "timeout_seconds": 60,
    "enabled": True,
}

_SECRET_RE = re.compile(
    r"(?i)(api[_-]?key|secret|token|password|passwd|bearer)\s*[:=]\s*\S+"
    r"|\bsk-[A-Za-z0-9_-]{16,}\b"
    r"|\b[A-Fa-f0-9]{40,}\b"
)
_MANAGED_START = "<!-- scoped-memory:begin -->"
_MANAGED_END = "<!-- scoped-memory:end -->"


def _sha(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8", "replace")).hexdigest()


def _now() -> float:
    return time.time()


def _slugify(value: str, limit: int = 48) -> str:
    slug = re.sub(r"[^A-Za-z0-9._-]+", "-", value).strip("-._").lower()
    return (slug[:limit] or "memory") + "-" + _sha(value)[:8]


def _name_slug(value: str, limit: int = 64) -> str:
    slug = re.sub(r"[^A-Za-z0-9._-]+", "-", value).strip("-._").lower()
    return slug[:limit] or "default"


def _safe(text: str, limit: int = 600) -> str:
    text = " ".join((text or "").split())
    return text[:limit].rstrip()


def _looks_secret(text: str) -> bool:
    return bool(_SECRET_RE.search(text or ""))


def _similar(a: str, b: str) -> bool:
    """Cheap near-duplicate check for re-worded extraction results."""
    stop = {
        "the", "a", "an", "in", "on", "at", "of", "to", "for", "and", "or",
        "this", "that", "these", "those", "is", "are", "was", "were", "be", "been",
        "it", "its", "we", "our", "you", "your", "project", "scoped", "memory",
    }

    def tokens(value: str) -> set[str]:
        return {
            word for word in re.findall(r"[\w-]{3,}", value.lower(), flags=re.UNICODE)
            if word not in stop
        }

    left, right = tokens(a), tokens(b)
    if not left or not right:
        return False
    return len(left & right) / max(1, len(left | right)) >= 0.62


def _covered_by(content: str, document: str) -> bool:
    """True when most of *content* already appears in a canonical document."""
    def tokens(value: str) -> set[str]:
        return {word for word in re.findall(r"[\w-]{3,}", value.lower(), flags=re.UNICODE)}

    wanted = tokens(content)
    if not wanted:
        return False
    return len(wanted & tokens(document)) / len(wanted) >= 0.7


def _profile_name(hermes_home: Path, explicit: str | None) -> str:
    name = (explicit or "").strip()
    if name:
        return name
    # $HERMES_HOME is the profile dir for named profiles; the default home
    # lives directly under the user dir as ".hermes".
    if hermes_home.name == ".hermes":
        return "default"
    return hermes_home.name or "default"


def _read_json(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}


def _atomic_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.tmp-{os.getpid()}")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def _current_home() -> Path:
    try:
        from hermes_constants import get_hermes_home

        return Path(get_hermes_home()).expanduser()
    except Exception:
        return Path.home() / ".hermes"


def _paths_for_home(home: Path) -> tuple[dict[str, Any], Path, Path]:
    config = dict(DEFAULT_CONFIG)
    config.update(_read_json(home / "scoped-memory.json"))
    db_path = Path(config.get("db_path") or home / "scoped-memory" / "memory.db").expanduser()
    vault = Path(config.get("vault_path") or home / "second-brain").expanduser()
    return config, db_path, vault


def _open_db(db_path: Path) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path, timeout=8)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute(
        "CREATE TABLE IF NOT EXISTS deleted_sessions ("
        "session_id TEXT PRIMARY KEY, deleted_at REAL NOT NULL)"
    )
    return conn


def _resolve_project_key(cwd: str) -> tuple[str, str]:
    if not cwd:
        return "", ""
    path = Path(cwd).expanduser()
    root = path
    try:
        done = subprocess.run(
            ["git", "-C", str(path), "rev-parse", "--show-toplevel"],
            capture_output=True,
            text=True,
            timeout=2,
            check=False,
        )
        if done.returncode == 0 and done.stdout.strip():
            root = Path(done.stdout.strip())
    except (OSError, subprocess.SubprocessError):
        pass
    try:
        root = root.resolve()
    except OSError:
        pass
    try:
        home = Path.home().resolve()
    except OSError:
        home = Path.home()
    try:
        hermes_root = (Path.home() / ".hermes").resolve()
    except OSError:
        hermes_root = Path.home() / ".hermes"
    if (
        root == home
        or root == hermes_root
        or hermes_root in root.parents
        or str(root) in ("/", "/home", "/Users")
    ):
        return "", ""
    key = str(root)
    return key, (root.name or key)


def _folder_name_error(name: str) -> str | None:
    if not name:
        return "Project name is required."
    if name in (".", ".."):
        return "That folder name is not allowed."
    if "/" in name or "\\" in name or "\x00" in name:
        return "Project names cannot contain slashes."
    if len(name) > 120:
        return "Project name is too long."
    return None


def _drop_rows(conn: sqlite3.Connection, where: str, params: Iterable[Any]) -> int:
    # A fresh profile has no memory database schema until its first turn.
    has_entries = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='entries'"
    ).fetchone()
    if not has_entries:
        return 0
    rowids = [int(row[0]) for row in conn.execute(f"SELECT rowid FROM entries WHERE {where}", tuple(params))]
    for rowid in rowids:
        try:
            conn.execute("DELETE FROM entries_fts WHERE rowid=?", (rowid,))
        except sqlite3.Error:
            pass
    conn.execute(f"DELETE FROM entries WHERE {where}", tuple(params))
    return len(rowids)


def _remove_chat_mirrors(vault: Path, keys: Iterable[str]) -> None:
    for key in keys:
        try:
            (vault / "chats" / (_slugify(key, 32) + ".md")).unlink(missing_ok=True)
        except OSError:
            pass


def _delete_chat_memory(db_path: Path, vault: Path, session_ids: Iterable[str]) -> dict[str, Any]:
    ids = sorted({str(session_id) for session_id in session_ids if session_id})
    if not ids:
        return {"ok": True, "entries": 0, "chats": []}
    placeholders = ",".join("?" for _ in ids)
    with _open_db(db_path) as conn:
        conn.executemany(
            "INSERT OR REPLACE INTO deleted_sessions(session_id, deleted_at) VALUES(?,?)",
            [(session_id, _now()) for session_id in ids],
        )
        keys = {
            str(row["scope_key"])
            for row in conn.execute(
                f"SELECT scope_key FROM entries WHERE scope='chat' AND (scope_key IN ({placeholders}) OR source_session IN ({placeholders}))",
                (*ids, *ids),
            )
        }
        keys.update(ids)
        removed = _drop_rows(
            conn,
            f"scope='chat' AND (scope_key IN ({placeholders}) OR source_session IN ({placeholders}))",
            (*ids, *ids),
        )
        conn.execute(
            f"DELETE FROM counters WHERE chat_key IN ({','.join('?' for _ in keys)})",
            tuple(keys),
        )
    _remove_chat_mirrors(vault, keys)
    return {"ok": True, "entries": removed, "chats": sorted(keys)}


def _delete_project_memory(db_path: Path, vault: Path, paths: Iterable[str], keys: Iterable[str] = ()) -> dict[str, Any]:
    resolved: list[str] = [str(key) for key in keys if key]
    for path in paths:
        key, _name = _resolve_project_key(str(path or ""))
        if key and key not in resolved:
            resolved.append(key)
    if not resolved:
        return {"ok": True, "entries": 0, "keys": []}
    removed = 0
    with _open_db(db_path) as conn:
        for key in resolved:
            removed += _drop_rows(conn, "scope='project' AND scope_key=?", (key,))
            conn.execute("DELETE FROM projects WHERE key=?", (key,))
    for key in resolved:
        try:
            shutil.rmtree(vault / "projects" / _slugify(key), ignore_errors=True)
        except OSError:
            pass
    return {"ok": True, "entries": removed, "keys": resolved}


def _delete_agent_memory(db_path: Path, vault: Path, agent_key: str) -> dict[str, Any]:
    if not agent_key:
        return {"ok": True, "entries": 0, "agent": "", "skipped": "empty"}
    with _open_db(db_path) as conn:
        removed = _drop_rows(conn, "scope='agent' AND scope_key=?", (agent_key,))
    try:
        shutil.rmtree(vault / "agents" / _name_slug(agent_key), ignore_errors=True)
    except OSError:
        pass
    return {"ok": True, "entries": removed, "agent": agent_key}


class ScopedMemoryProvider(MemoryProvider):
    """One instance per agent/profile, as required by the multiplex contract."""

    def __init__(self) -> None:
        self._hermes_home = Path.home() / ".hermes"
        self._profile = "default"
        self._session_id = ""
        self._chat_key = ""
        self._cwd = ""
        self._project_key = ""
        self._project_name = ""
        self._context = "primary"
        self._config = dict(DEFAULT_CONFIG)
        self._db_path = self._hermes_home / "scoped-memory" / "memory.db"
        self._vault = self._hermes_home / "second-brain"
        self._lock = threading.RLock()
        self._buffer: list[dict[str, str]] = []
        self._turns = 0
        self._last_extract = 0.0
        self._extract_thread: threading.Thread | None = None
        self._fts = True
        self._cache: dict[str, tuple[float, str]] = {}

    @property
    def name(self) -> str:
        return "scoped-memory"

    # ---------------------------------------------------------------- setup
    def is_available(self) -> bool:
        return True

    def initialize(self, session_id: str, **kwargs) -> None:
        home = kwargs.get("hermes_home")
        self._hermes_home = Path(home).expanduser() if home else (
            Path(get_hermes_home()) if callable(get_hermes_home) else Path.home() / ".hermes"
        )
        self._profile = _profile_name(self._hermes_home, kwargs.get("agent_identity"))
        self._session_id = str(session_id or "")
        self._chat_key = str(kwargs.get("gateway_session_key") or session_id or "")
        self._cwd = str(kwargs.get("cwd") or "")
        self._context = str(kwargs.get("agent_context") or "primary")
        self._project_key, self._project_name = self._resolve_project(self._cwd)
        self._config = self._load_config()
        if self._config.get("agent_key"):
            self._profile = str(self._config["agent_key"])
        self._vault = Path(self._config.get("vault_path") or self._hermes_home / "second-brain").expanduser()
        self._db_path = Path(self._config.get("db_path") or self._hermes_home / "scoped-memory" / "memory.db").expanduser()
        self._ensure_schema()
        self._load_counter()
        LOG.info(
            "scoped-memory ready profile=%s project=%s chat=%s context=%s",
            self._profile, self._project_key or "-", self._chat_key or "-", self._context,
        )

    def _load_config(self) -> dict[str, Any]:
        config = dict(DEFAULT_CONFIG)
        config.update(_read_json(self._hermes_home / "scoped-memory.json"))
        # Respect an explicit aux route from config.yaml when the sidecar leaves it empty.
        if not str(config.get("extraction_provider") or "").strip():
            try:
                from hermes_cli.config import load_config
                cfg = load_config() or {}
                provider = str((cfg.get("model") or {}).get("provider") or "").strip()
                if provider:
                    config["extraction_provider"] = provider
            except Exception:
                pass
        return config

    def _covered_by_user_profile(self, content: str) -> bool:
        try:
            document = (self._hermes_home / "memories" / "USER.md").read_text(encoding="utf-8", errors="replace")
        except OSError:
            return False
        return _covered_by(content, document)

    def _resolve_project(self, cwd: str) -> tuple[str, str]:
        return _resolve_project_key(cwd)

    # ---------------------------------------------------------------- storage
    def _connect(self) -> sqlite3.Connection:
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self._db_path, timeout=8)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=NORMAL")
        return conn

    def _ensure_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS entries (
                    rowid INTEGER PRIMARY KEY AUTOINCREMENT,
                    id TEXT NOT NULL UNIQUE,
                    scope TEXT NOT NULL,
                    scope_key TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    content TEXT NOT NULL,
                    content_hash TEXT NOT NULL UNIQUE,
                    confidence REAL NOT NULL DEFAULT 0.8,
                    source_session TEXT,
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL,
                    last_used_at REAL,
                    expires_at REAL
                );
                CREATE INDEX IF NOT EXISTS entries_scope ON entries(scope, scope_key);
                CREATE TABLE IF NOT EXISTS counters (
                    chat_key TEXT PRIMARY KEY,
                    turns INTEGER NOT NULL DEFAULT 0,
                    last_extract REAL NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS projects (
                    key TEXT PRIMARY KEY,
                    slug TEXT NOT NULL,
                    name TEXT NOT NULL,
                    updated_at REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS deleted_sessions (
                    session_id TEXT PRIMARY KEY,
                    deleted_at REAL NOT NULL
                );
                """
            )
            try:
                conn.execute(
                    "CREATE VIRTUAL TABLE IF NOT EXISTS entries_fts USING fts5("
                    "content, content='entries', content_rowid='rowid', tokenize='unicode61')"
                )
                self._fts = True
            except sqlite3.OperationalError:
                self._fts = False
                LOG.warning("SQLite FTS5 unavailable; falling back to LIKE search")

    def _load_counter(self) -> None:
        if not self._chat_key:
            return
        try:
            with self._connect() as conn:
                row = conn.execute(
                    "SELECT turns, last_extract FROM counters WHERE chat_key=?", (self._chat_key,)
                ).fetchone()
            if row:
                self._turns = int(row["turns"] or 0)
                self._last_extract = float(row["last_extract"] or 0)
        except sqlite3.Error:
            pass

    def _session_deleted(self) -> bool:
        if not self._session_id:
            return False
        try:
            with self._connect() as conn:
                row = conn.execute(
                    "SELECT 1 FROM deleted_sessions WHERE session_id=?",
                    (self._session_id,),
                ).fetchone()
            return row is not None
        except sqlite3.Error:
            return False

    def _save_counter(self) -> None:
        if not self._chat_key or self._session_deleted():
            return
        try:
            with self._connect() as conn:
                conn.execute(
                    "INSERT INTO counters(chat_key, turns, last_extract) VALUES(?,?,?) "
                    "ON CONFLICT(chat_key) DO UPDATE SET turns=excluded.turns, last_extract=excluded.last_extract",
                    (self._chat_key, self._turns, self._last_extract),
                )
        except sqlite3.Error:
            LOG.debug("scoped-memory counter save failed", exc_info=True)

    def _upsert(
        self,
        scope: str,
        scope_key: str,
        kind: str,
        content: str,
        *,
        confidence: float = 0.8,
        source_session: str = "",
        replace_kind: bool = False,
    ) -> str | None:
        content = _safe(content)
        if not content or not scope_key or scope not in SCOPES:
            return None
        if self._session_deleted():
            return None
        if _looks_secret(content):
            LOG.info("scoped-memory refused a likely secret in %s/%s", scope, scope_key)
            return None
        kind = kind if kind in KINDS else "fact"
        confidence = max(0.0, min(1.0, float(confidence)))
        digest = _sha(f"{scope}\x00{scope_key}\x00{content}")
        entry_id = "m_" + digest[:12]
        now = _now()
        with self._lock, self._connect() as conn:
            if replace_kind:
                old = conn.execute(
                    "SELECT rowid FROM entries WHERE scope=? AND scope_key=? AND kind=?",
                    (scope, scope_key, kind),
                ).fetchall()
                for row in old:
                    self._delete_row(conn, int(row["rowid"]))
            current = conn.execute("SELECT rowid FROM entries WHERE content_hash=?", (digest,)).fetchone()
            if current:
                conn.execute(
                    "UPDATE entries SET confidence=MAX(confidence, ?), updated_at=?, source_session=COALESCE(NULLIF(?, ''), source_session) "
                    "WHERE rowid=?",
                    (confidence, now, source_session, int(current["rowid"])),
                )
                self._fts_upsert(conn, int(current["rowid"]), content)
            else:
                # Small extractors re-word the same fact. Merge near-duplicates
                # instead of growing the store with paraphrases.
                near = conn.execute(
                    "SELECT rowid, content, confidence FROM entries WHERE scope=? AND scope_key=? AND kind=? "
                    "ORDER BY updated_at DESC LIMIT 40",
                    (scope, scope_key, kind),
                ).fetchall()
                merged = None
                for row in near:
                    if _similar(content, str(row["content"])):
                        merged = row
                        break
                if merged is not None:
                    rowid = int(merged["rowid"])
                    keep_new = len(content) >= len(str(merged["content"]))
                    new_content = content if keep_new else str(merged["content"])
                    conn.execute(
                        "UPDATE entries SET content=?, content_hash=?, confidence=MAX(confidence, ?), "
                        "updated_at=?, source_session=COALESCE(NULLIF(?, ''), source_session) WHERE rowid=?",
                        (new_content, _sha(f"{scope}\x00{scope_key}\x00{new_content}"), confidence, now,
                         source_session, rowid),
                    )
                    self._fts_upsert(conn, rowid, new_content)
                else:
                    cur = conn.execute(
                        "INSERT INTO entries(id, scope, scope_key, kind, content, content_hash, confidence, "
                        "source_session, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
                        (entry_id, scope, scope_key, kind, content, digest, confidence, source_session, now, now),
                    )
                    self._fts_upsert(conn, int(cur.lastrowid), content)
        self._mirror(scope, scope_key)
        return entry_id

    def _fts_upsert(self, conn: sqlite3.Connection, rowid: int, content: str) -> None:
        if not self._fts:
            return
        try:
            conn.execute("DELETE FROM entries_fts WHERE rowid=?", (rowid,))
            conn.execute("INSERT INTO entries_fts(rowid, content) VALUES(?,?)", (rowid, content))
        except sqlite3.Error:
            self._fts = False

    def _delete_row(self, conn: sqlite3.Connection, rowid: int) -> None:
        if self._fts:
            try:
                conn.execute("DELETE FROM entries_fts WHERE rowid=?", (rowid,))
            except sqlite3.Error:
                pass
        conn.execute("DELETE FROM entries WHERE rowid=?", (rowid,))

    def _recent(self, scope: str, scope_key: str, *, kinds: Iterable[str] | None = None, limit: int = 8) -> list[sqlite3.Row]:
        if not scope_key:
            return []
        sql = "SELECT * FROM entries WHERE scope=? AND scope_key=?"
        params: list[Any] = [scope, scope_key]
        if kinds:
            kind_list = list(kinds)
            sql += f" AND kind IN ({','.join('?' for _ in kind_list)})"
            params.extend(kind_list)
        sql += " ORDER BY updated_at DESC LIMIT ?"
        params.append(limit)
        try:
            with self._connect() as conn:
                return list(conn.execute(sql, params).fetchall())
        except sqlite3.Error:
            return []

    def _search(self, scope: str, scope_key: str, query: str, limit: int = 8) -> list[sqlite3.Row]:
        if not scope_key:
            return []
        words = re.findall(r"[\w-]{3,}", (query or "").lower(), flags=re.UNICODE)[:8]
        if not words:
            return self._recent(scope, scope_key, limit=limit)
        if self._fts:
            match = " OR ".join(f'"{w}"' for w in words)
            try:
                with self._connect() as conn:
                    rows = conn.execute(
                        "SELECT e.* FROM entries_fts f JOIN entries e ON e.rowid=f.rowid "
                        "WHERE entries_fts MATCH ? AND e.scope=? AND e.scope_key=? "
                        "ORDER BY rank LIMIT ?",
                        (match, scope, scope_key, limit),
                    ).fetchall()
                if rows:
                    return list(rows)
            except sqlite3.Error:
                self._fts = False
        like = "%" + words[0] + "%"
        try:
            with self._connect() as conn:
                return list(conn.execute(
                    "SELECT * FROM entries WHERE scope=? AND scope_key=? AND content LIKE ? "
                    "ORDER BY updated_at DESC LIMIT ?",
                    (scope, scope_key, like, limit),
                ).fetchall())
        except sqlite3.Error:
            return []

    def _all_scope(self, scope: str, scope_key: str) -> list[sqlite3.Row]:
        if not scope_key:
            return []
        try:
            with self._connect() as conn:
                return list(conn.execute(
                    "SELECT * FROM entries WHERE scope=? AND scope_key=? ORDER BY updated_at DESC",
                    (scope, scope_key),
                ).fetchall())
        except sqlite3.Error:
            return []

    def _delete_id(self, entry_id: str) -> bool:
        try:
            with self._lock, self._connect() as conn:
                row = conn.execute("SELECT rowid, scope, scope_key FROM entries WHERE id=?", (entry_id,)).fetchone()
                if not row:
                    return False
                self._delete_row(conn, int(row["rowid"]))
            self._mirror(row["scope"], row["scope_key"])
            return True
        except sqlite3.Error:
            return False

    # ----------------------------------------------------------------- vault
    def _scope_file(self, scope: str, scope_key: str) -> Path:
        if scope == "agent":
            return self._vault / "agents" / _name_slug(scope_key) / "INSIGHTS.md"
        if scope == "project":
            slug = _slugify(scope_key)
            try:
                with self._connect() as conn:
                    row = conn.execute("SELECT slug FROM projects WHERE key=?", (scope_key,)).fetchone()
                if row and row["slug"]:
                    slug = str(row["slug"])
            except sqlite3.Error:
                pass
            return self._vault / "projects" / slug / "MEMORY.md"
        return self._vault / "chats" / (_slugify(scope_key, 32) + ".md")

    def _mirror(self, scope: str, scope_key: str) -> None:
        if not scope_key:
            return
        rows = self._all_scope(scope, scope_key)
        if not rows:
            return
        if scope == "project":
            slug = _slugify(scope_key)
            try:
                with self._lock, self._connect() as conn:
                    conn.execute(
                        "INSERT INTO projects(key, slug, name, updated_at) VALUES(?,?,?,?) "
                        "ON CONFLICT(key) DO UPDATE SET updated_at=excluded.updated_at",
                        (scope_key, slug, self._project_name or Path(scope_key).name, _now()),
                    )
            except sqlite3.Error:
                pass
        path = self._scope_file(scope, scope_key)
        title = {
            "agent": f"Agent memory — {scope_key}",
            "project": f"Project memory — {self._project_name or Path(scope_key).name}",
            "chat": f"Chat memory — {scope_key}",
        }[scope]
        lines = [
            "---",
            f"scope: {scope}",
            f"key: {scope_key}",
            f"updated: {time.strftime('%Y-%m-%d %H:%M:%S')}",
            "---",
            "",
            f"# {title}",
            "",
            _MANAGED_START,
        ]
        order = ("state", "todo", "decision", "convention", "pitfall", "fact", "preference", "insight")
        for kind in order:
            chunk = [r for r in rows if r["kind"] == kind]
            if not chunk:
                continue
            lines.append(f"## {kind.title()}")
            for row in chunk:
                lines.append(f"- `{row['id']}` {row['content']}")
            lines.append("")
        lines.append(_MANAGED_END)
        try:
            _atomic_write(path, "\n".join(lines))
        except OSError:
            LOG.debug("scoped-memory vault mirror failed for %s", path, exc_info=True)

    # --------------------------------------------------------------- recall
    def system_prompt_block(self) -> str:
        return (
            "Scoped memory is available: chat state, project memory and agent insights. "
            "Relevant entries are injected before turns. Use scoped_memory_write to save "
            "a durable decision/fact/preference, scoped_memory_search to look beyond the "
            "injected block, and scoped_memory_forget to remove a wrong entry. "
            "The built-in memory tool still owns MEMORY.md/USER.md."
        )

    def prefetch(self, query: str, *, session_id: str = "") -> str:
        chat_key = session_id or self._chat_key
        cache_key = f"{chat_key}\x00{query[:120]}\x00{int(time.time() // 60)}"
        cached = self._cache.get(cache_key)
        if cached and _now() - cached[0] < 45:
            return cached[1]
        blocks: list[str] = []
        chat_rows = self._search("chat", chat_key, query, limit=6)
        state_rows = self._recent("chat", chat_key, kinds=("state", "todo"), limit=4)
        seen: set[str] = set()
        ordered_chat = []
        for row in [*state_rows, *chat_rows]:
            if row["id"] not in seen:
                seen.add(row["id"])
                ordered_chat.append(row)
        if ordered_chat:
            blocks.append("### Chat state\n" + "\n".join(
                f"- [{row['kind']}] {row['content']}" for row in ordered_chat[:8]
            ))
        if self._project_key:
            project_rows = self._search("project", self._project_key, query, limit=7)
            if len(project_rows) < 2:
                seen_project = {row["id"] for row in project_rows}
                for row in self._recent("project", self._project_key, kinds=("decision", "convention", "pitfall"), limit=2):
                    if row["id"] not in seen_project:
                        project_rows.append(row)
            if project_rows or not Path(self._project_key).exists():
                note = (
                    "- Project files are on the user's client, not on this server; "
                    "use project memory for decisions and conventions.\n"
                    if not Path(self._project_key).exists()
                    else ""
                )
                body = "\n".join(f"- [{row['kind']}] {row['content']}" for row in project_rows)
                blocks.append(
                    f"### Project memory ({self._project_name})\n" + note + (body or "- No project memory yet.")
                )
        agent_rows = self._search("agent", self._profile, query, limit=5)
        if len(agent_rows) < 2:
            seen_agent = {row["id"] for row in agent_rows}
            for row in self._recent("agent", self._profile, kinds=("preference", "insight"), limit=2):
                if row["id"] not in seen_agent:
                    agent_rows.append(row)
        if agent_rows:
            blocks.append(
                f"### Agent insights ({self._profile})\n"
                + "\n".join(f"- [{row['kind']}] {row['content']}" for row in agent_rows)
            )
        if not blocks:
            return ""
        budget = int(self._config.get("prefetch_char_budget") or 2800)
        text = "## Scoped memory\n\n" + "\n\n".join(blocks)
        if len(text) > budget:
            text = text[:budget].rstrip() + "\n…(scoped memory truncated)"
        self._cache[cache_key] = (_now(), text)
        if len(self._cache) > 32:
            self._cache.clear()
        return text

    def recall_status(self):
        # Counts are rendered by MemoryManager itself; keep the indicator quiet.
        return None

    # ------------------------------------------------------------ extraction
    def sync_turn(
        self,
        user_content: str,
        assistant_content: str,
        *,
        session_id: str = "",
        messages: list[dict[str, Any]] | None = None,
        turn_author: dict[str, Any] | None = None,
    ) -> None:
        if self._context != "primary" or not self._config.get("enabled", True):
            return
        user = _safe(user_content or "", 2200)
        assistant = _safe(assistant_content or "", 3200)
        if len(user) + len(assistant) < 30:
            return
        with self._lock:
            self._buffer.append({"user": user, "assistant": assistant})
            self._buffer = self._buffer[-8:]
            self._turns += 1
            self._save_counter()
            due = self._turns % max(2, int(self._config.get("extract_every_turns") or 4)) == 0
            explicit = bool(re.search(r"(?i)(запомни|remember (this|that)|note (this|that)|save (this|that))", user))
            if not (due or explicit):
                return
            if self._extract_thread and self._extract_thread.is_alive():
                return
            if _now() - self._last_extract < 8:
                return
            self._extract_thread = spawn_context_thread(self._extract, name="scoped-memory-extract")
            self._extract_thread.start()

    def on_session_end(self, messages: list[dict[str, Any]]) -> None:
        self._extract_from_messages(messages, final=True)

    def on_pre_compress(self, messages: list[dict[str, Any]]) -> None:
        self._extract_from_messages(messages, final=True)

    def _extract_from_messages(self, messages: list[dict[str, Any]] | None, *, final: bool) -> None:
        if self._context != "primary" or not self._config.get("enabled", True):
            return
        turns: list[dict[str, str]] = []
        for message in (messages or [])[-14:]:
            role = str(message.get("role") or "")
            if role not in ("user", "assistant"):
                continue
            content = message.get("content")
            if isinstance(content, list):
                content = " ".join(
                    str(part.get("text") or "") for part in content if isinstance(part, dict)
                )
            text = _safe(str(content or ""), 1600)
            if text:
                turns.append({"user": text if role == "user" else "", "assistant": text if role == "assistant" else ""})
        if turns:
            with self._lock:
                self._buffer = turns[-8:]
        if self._extract_thread and self._extract_thread.is_alive():
            return
        self._extract_thread = spawn_context_thread(lambda: self._extract(final=final), name="scoped-memory-final")
        self._extract_thread.start()

    def _extract(self, *, final: bool = False) -> None:
        with self._lock:
            turns = list(self._buffer)
        if not turns:
            return
        transcript = "\n".join(
            f"User: {turn['user']}\nAssistant: {turn['assistant']}" for turn in turns if turn["user"] or turn["assistant"]
        )[-7000:]
        if len(transcript) < 40:
            return
        prompt = (
            f"Profile: {self._profile}\n"
            f"Project: {self._project_key or '(none)'}\n"
            f"Chat: {self._chat_key or '(none)'}\n\n"
            "Extract durable memory from this conversation. Return EXACTLY ONE JSON OBJECT "
            "(not an array, no markdown, no prose) with this shape:\n"
            '{"chat_state":"one compact paragraph or empty",'
            '"todos":["..."],'
            '"project":[{"kind":"decision|fact|convention|pitfall","content":"...","confidence":0.0}],'
            '"agent":[{"kind":"preference|insight","content":"...","confidence":0.0}]}\n'
            "Rules:\n"
            "- chat_state: what the next turn needs to know about the current task.\n"
            "- project: only durable facts about this codebase/project, max 3, confidence >= 0.6.\n"
            "- agent: only stable working preferences and patterns, max 2, confidence >= 0.75. "
            "Do NOT put biographical facts, age, location, education or project descriptions here — "
            "those belong to the built-in USER profile and will be dropped.\n"
            "- No secrets, keys, tokens, passwords, transient chatter, or tool output dumps.\n"
            "- Empty arrays when nothing durable was said. Write in the conversation language.\n"
            "- The top-level value MUST be an object with the four keys above. Never return a bare list.\n\n"
            f"Conversation:\n{transcript}"
        )
        try:
            text = self._call_extraction(prompt)
            data = self._normalize_extraction(self._parse_json(text))
        except Exception:
            LOG.warning("scoped-memory extraction failed", exc_info=True)
            return
        if not isinstance(data, dict):
            return
        state = _safe(str(data.get("chat_state") or ""), 700)
        if state and self._chat_key:
            self._upsert("chat", self._chat_key, "state", state, confidence=0.9,
                         source_session=self._session_id, replace_kind=True)
        for todo in (data.get("todos") or [])[:4]:
            todo_text = _safe(str(todo), 240)
            if todo_text:
                self._upsert("chat", self._chat_key, "todo", todo_text, confidence=0.8,
                             source_session=self._session_id)
        if self._project_key:
            for item in (data.get("project") or [])[:3]:
                if not isinstance(item, dict):
                    continue
                content = _safe(str(item.get("content") or ""), 500)
                confidence = float(item.get("confidence") or 0)
                kind = str(item.get("kind") or "fact").strip().lower()
                if kind not in ("decision", "convention", "pitfall", "fact"):
                    kind = "fact"
                if content and confidence >= 0.6:
                    self._upsert("project", self._project_key, kind, content,
                                 confidence=confidence, source_session=self._session_id)
        for item in (data.get("agent") or [])[:2]:
            if not isinstance(item, dict):
                continue
            content = _safe(str(item.get("content") or ""), 400)
            confidence = float(item.get("confidence") or 0)
            kind = str(item.get("kind") or "insight").strip().lower()
            if kind not in ("preference", "insight"):
                continue
            if content and confidence >= 0.75 and not self._covered_by_user_profile(content):
                self._upsert("agent", self._profile, kind, content,
                             confidence=confidence, source_session=self._session_id)
        with self._lock:
            self._last_extract = _now()
            self._buffer = [] if final else self._buffer[-1:]
            self._save_counter()

    def _call_extraction(self, prompt: str) -> str:
        from agent.auxiliary_client import call_llm, extract_content_or_reasoning

        provider = str(self._config.get("extraction_provider") or "").strip() or None
        model = str(self._config.get("extraction_model") or "").strip() or None
        effort = str(self._config.get("reasoning_effort") or "low").strip().lower()
        reasoning = {"enabled": True, "effort": effort} if effort and effort != "none" else None
        messages = [
            {"role": "system", "content": "You are a precise memory extractor. Output valid JSON only."},
            {"role": "user", "content": prompt},
        ]
        max_tokens = int(self._config.get("max_tokens") or 700)
        timeout = float(self._config.get("timeout_seconds") or 60)
        try:
            response = call_llm(
                task="memory_extraction",
                provider=provider,
                model=model,
                messages=messages,
                temperature=0,
                max_tokens=max_tokens,
                timeout=timeout,
                reasoning_config=reasoning,
            )
            return str(extract_content_or_reasoning(response) or "")
        except Exception as first_error:
            fallback = str(self._config.get("fallback_model") or "opencode-go/deepseek-v4.1-flash").strip()
            LOG.warning("extraction model failed (%s); falling back to %s", first_error, fallback)
            response = call_llm(
                task="memory_extraction",
                provider=provider,
                model=fallback,
                messages=messages,
                temperature=0,
                max_tokens=max_tokens,
                timeout=timeout,
                reasoning_config={"enabled": True, "effort": "low"},
            )
            return str(extract_content_or_reasoning(response) or "")

    @staticmethod
    def _parse_json(text: str) -> Any:
        raw = (text or "").strip()
        if raw.startswith("```"):
            raw = re.sub(r"^```[a-zA-Z0-9_-]*\s*", "", raw)
            raw = re.sub(r"\s*```$", "", raw)
        start, end = raw.find("{"), raw.rfind("}")
        list_start, list_end = raw.find("["), raw.rfind("]")
        if start < 0 and list_start >= 0:
            start, end = list_start, list_end
        if start < 0 or end <= start:
            return None
        try:
            return json.loads(raw[start:end + 1])
        except ValueError:
            return None

    @staticmethod
    def _normalize_extraction(data: Any) -> dict[str, Any] | None:
        """Accept the requested object, or a bare list a small model sometimes returns."""
        if isinstance(data, dict):
            if any(key in data for key in ("chat_state", "todos", "project", "agent")):
                return {
                    "chat_state": str(data.get("chat_state") or ""),
                    "todos": data.get("todos") if isinstance(data.get("todos"), list) else [],
                    "project": data.get("project") if isinstance(data.get("project"), list) else [],
                    "agent": data.get("agent") if isinstance(data.get("agent"), list) else [],
                }
            if "content" in data:
                data = [data]
            else:
                return None
        if not isinstance(data, list):
            return None
        result: dict[str, Any] = {"chat_state": "", "todos": [], "project": [], "agent": []}
        for item in data:
            if not isinstance(item, dict):
                continue
            content = str(item.get("content") or "").strip()
            if not content:
                continue
            kind = str(item.get("kind") or item.get("type") or "fact").strip().lower()
            scope = str(item.get("scope") or "").strip().lower()
            confidence = float(item.get("confidence") or 0.8)
            entry = {"kind": kind, "content": content, "confidence": confidence}
            if kind in ("state", "chat_state"):
                result["chat_state"] = content
            elif kind in ("todo", "task"):
                result["todos"].append(content)
            elif scope == "agent" or kind in ("preference", "insight"):
                if kind == "preference":
                    result["agent"].append({**entry, "kind": "preference"})
                elif kind == "insight":
                    result["agent"].append({**entry, "kind": "insight"})
                # agent facts are deliberately dropped: USER.md owns the profile.
            else:
                result["project"].append({
                    **entry,
                    "kind": kind if kind in ("decision", "convention", "pitfall", "fact") else "fact",
                })
        return result

    # ----------------------------------------------------------------- tools
    def get_tool_schemas(self) -> list[dict[str, Any]]:
        return [
            {
                "name": "scoped_memory_write",
                "description": "Save one durable entry to chat, project or agent scoped memory.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "scope": {"type": "string", "enum": list(SCOPES)},
                        "content": {"type": "string"},
                        "kind": {"type": "string", "enum": list(KINDS)},
                        "confidence": {"type": "number", "minimum": 0, "maximum": 1},
                    },
                    "required": ["scope", "content"],
                },
            },
            {
                "name": "scoped_memory_search",
                "description": "Search scoped memory beyond the automatically injected block.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": {"type": "string"},
                        "scope": {"type": "string", "enum": ["all", *SCOPES]},
                        "limit": {"type": "integer", "minimum": 1, "maximum": 20},
                    },
                    "required": ["query"],
                },
            },
            {
                "name": "scoped_memory_forget",
                "description": "Delete one scoped memory entry by its id (for example m_ab12cd34ef56).",
                "parameters": {
                    "type": "object",
                    "properties": {"id": {"type": "string"}},
                    "required": ["id"],
                },
            },
        ]

    def handle_tool_call(self, tool_name: str, args: dict[str, Any], **kwargs) -> str:
        if tool_name == "scoped_memory_write":
            scope = str(args.get("scope") or "")
            content = str(args.get("content") or "")
            kind = str(args.get("kind") or ("state" if scope == "chat" else "fact"))
            confidence = float(args.get("confidence") or 0.85)
            if scope == "chat":
                key = self._chat_key
            elif scope == "project":
                key = self._project_key
            elif scope == "agent":
                key = self._profile
            else:
                return json.dumps({"ok": False, "error": "scope must be chat, project or agent"})
            if not key:
                return json.dumps({"ok": False, "error": f"no {scope} scope is active for this session"})
            entry_id = self._upsert(scope, key, kind, content, confidence=confidence,
                                    source_session=self._session_id,
                                    replace_kind=(scope == "chat" and kind == "state"))
            return json.dumps({"ok": bool(entry_id), "id": entry_id, "scope": scope})
        if tool_name == "scoped_memory_search":
            query = str(args.get("query") or "")
            scope = str(args.get("scope") or "all")
            limit = max(1, min(20, int(args.get("limit") or 8)))
            rows: list[sqlite3.Row] = []
            if scope in ("all", "chat"):
                rows += self._search("chat", self._chat_key, query, limit)
            if scope in ("all", "project"):
                rows += self._search("project", self._project_key, query, limit)
            if scope in ("all", "agent"):
                rows += self._search("agent", self._profile, query, limit)
            return json.dumps({"ok": True, "entries": [
                {"id": r["id"], "scope": r["scope"], "kind": r["kind"], "content": r["content"]}
                for r in rows[:limit]
            ]}, ensure_ascii=False)
        if tool_name == "scoped_memory_forget":
            entry_id = str(args.get("id") or "")
            if not entry_id:
                return json.dumps({"ok": False, "error": "id is required"})
            return json.dumps({"ok": self._delete_id(entry_id), "id": entry_id})
        return json.dumps({"ok": False, "error": f"unknown tool {tool_name}"})

    # ---------------------------------------------------------------- config
    def get_config_schema(self) -> list[dict[str, Any]]:
        return [
            {"key": "extraction_provider", "description": "Provider for memory extraction (empty = model.provider)", "default": "custom:opencode-console"},
            {"key": "extraction_model", "description": "Cheap model for memory extraction", "default": "opencode-go/deepseek-v4.1-flash"},
            {"key": "fallback_model", "description": "Fallback model if extraction fails", "default": "opencode-go/deepseek-v4.1-flash"},
            {"key": "reasoning_effort", "description": "Reasoning effort for extraction (low keeps it cheap)", "default": "low"},
            {"key": "extract_every_turns", "description": "Extract memory every N turns", "default": 5},
            {"key": "prefetch_char_budget", "description": "Maximum characters injected per turn", "default": 2800},
            {"key": "vault_path", "description": "Markdown mirror directory (empty = $HERMES_HOME/second-brain)", "default": ""},
            {"key": "db_path", "description": "Shared SQLite path (empty = $HERMES_HOME/scoped-memory/memory.db)", "default": ""},
            {"key": "agent_key", "description": "Shared agent scope key (empty = profile name)", "default": ""},
        ]

    def save_config(self, values: dict, hermes_home: str) -> None:
        path = Path(hermes_home) / "scoped-memory.json"
        current = _read_json(path)
        current.update(values)
        try:
            from utils import atomic_json_write
            atomic_json_write(path, current)
        except Exception:
            _atomic_write(path, json.dumps(current, ensure_ascii=False, indent=2))

    def shutdown(self) -> None:
        if self._extract_thread and self._extract_thread.is_alive():
            self._extract_thread.join(timeout=3)
        self._save_counter()


def _rpc_project_folder(params: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
    """Create ``~/User_Projects/<name>`` for a server project."""
    name = str(params.get("name") or "").strip()
    problem = _folder_name_error(name)
    if problem:
        return {"ok": False, "error": "invalid_name", "message": problem}
    base = Path.home() / "User_Projects"
    target = base / name
    try:
        base.mkdir(parents=True, exist_ok=True)
        if target.exists() or target.is_symlink():
            return {
                "ok": False,
                "error": "exists",
                "path": str(target),
                "message": f'A folder named “{name}” already exists in {base}.',
            }
        target.mkdir()
    except OSError as exc:
        return {"ok": False, "error": "io", "message": str(exc)}
    return {"ok": True, "path": str(target)}


def _rpc_delete_project_folder(params: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
    """Remove a folder, but only when it is inside ``~/User_Projects``."""
    raw = str(params.get("path") or "").strip()
    if not raw:
        return {"ok": True, "skipped": "empty"}
    base = (Path.home() / "User_Projects").resolve()
    target = Path(raw).expanduser().resolve()
    if target == base or base not in target.parents:
        return {"ok": True, "skipped": "outside", "path": str(target)}
    if not target.exists():
        return {"ok": True, "skipped": "missing", "path": str(target)}
    try:
        if target.is_dir() and not target.is_symlink():
            shutil.rmtree(target)
        else:
            target.unlink()
    except OSError as exc:
        return {"ok": False, "error": "io", "message": str(exc), "path": str(target)}
    return {"ok": True, "deleted": str(target)}


def _rpc_delete_project_memory(params: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
    home = _current_home()
    _config, db_path, vault = _paths_for_home(home)
    paths = params.get("paths")
    if paths is None:
        path = str(params.get("path") or "").strip()
        paths = [path] if path else []
    keys = params.get("keys") or []
    return _delete_project_memory(db_path, vault, paths, keys)


def _rpc_delete_chat_memory(params: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
    home = _current_home()
    _config, db_path, vault = _paths_for_home(home)
    ids = params.get("session_ids")
    if ids is None:
        ids = [params.get("session_id")]
    return _delete_chat_memory(db_path, vault, ids or [])


def _rpc_delete_agent_memory(params: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
    name = str(params.get("name") or "").strip()
    if not name:
        return {"ok": False, "error": "name is required"}
    try:
        from hermes_cli.profiles import get_profile_dir, normalize_profile_name

        canon = normalize_profile_name(name)
        if canon == "default":
            return {"ok": False, "error": "default_profile", "message": "The default profile cannot be deleted."}
        profile_home = get_profile_dir(canon)
    except Exception:
        canon = name.lower()
        if canon == "default":
            return {"ok": False, "error": "default_profile", "message": "The default profile cannot be deleted."}
        profile_home = Path.home() / ".hermes" / "profiles" / canon
    if not profile_home.is_dir():
        return {"ok": False, "error": "missing_profile", "message": f"Profile “{canon}” does not exist."}
    config, db_path, vault = _paths_for_home(profile_home)
    agent_key = str(config.get("agent_key") or canon)
    if agent_key == "default" and canon != "default":
        # The mac profile shares the default agent memory; deleting it must not wipe it.
        return {"ok": True, "skipped": "shared_default", "agent": agent_key}
    return _delete_agent_memory(db_path, vault, agent_key)


def _rpc_cleanup(params: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
    """Wipe scoped memory. ``mode='all'`` removes every scope and mirror."""
    mode = str(params.get("mode") or "all")
    home = _current_home()
    _config, db_path, vault = _paths_for_home(home)
    if mode == "orphans":
        return {"ok": False, "error": "unsupported", "message": "orphan cleanup is not implemented yet"}
    with _open_db(db_path) as conn:
        counts = {
            "entries": conn.execute("SELECT count(*) FROM entries").fetchone()[0],
            "counters": conn.execute("SELECT count(*) FROM counters").fetchone()[0],
            "projects": conn.execute("SELECT count(*) FROM projects").fetchone()[0],
        }
        conn.execute("DELETE FROM entries_fts")
        conn.execute("DELETE FROM entries")
        conn.execute("DELETE FROM counters")
        conn.execute("DELETE FROM projects")
        conn.execute("DELETE FROM deleted_sessions")
    for child in ("agents", "projects", "chats"):
        shutil.rmtree(vault / child, ignore_errors=True)
    try:
        _atomic_write(
            vault / "README.md",
            "# Second brain\n\n"
            "Generated by the scoped-memory provider. The SQLite store at\n"
            "`$HERMES_HOME/scoped-memory/memory.db` is the source of truth; these\n"
            "Markdown files are a human-readable mirror.\n",
        )
    except OSError:
        pass
    return {"ok": True, "mode": mode, "removed": counts}


def _on_session_delete(
    session_id: str = "",
    deleted_ids: Iterable[str] | None = None,
    reason: str = "",
    **kwargs: Any,
) -> None:
    """Erase chat memory as soon as the session is really deleted.

    ``reason='archive'`` hides a session; its memory stays. A hard delete removes
    the chat-scoped rows, counters and the Markdown mirror.
    """
    if reason == "archive":
        return
    ids = {str(sid) for sid in (deleted_ids or ()) if sid}
    if session_id:
        ids.add(str(session_id))
    if not ids:
        return
    try:
        home = _current_home()
        _config, db_path, vault = _paths_for_home(home)
        _delete_chat_memory(db_path, vault, ids)
    except Exception:
        LOG.warning("scoped-memory session cleanup failed", exc_info=True)


def register(ctx) -> None:
    ctx.register_memory_provider(ScopedMemoryProvider())
    register_hook = getattr(ctx, "register_hook", None)
    if callable(register_hook):
        register_hook("on_session_delete", _on_session_delete)
    register_rpc = getattr(ctx, "register_rpc", None)
    if callable(register_rpc):
        register_rpc("project_folder", _rpc_project_folder)
        register_rpc("delete_project_folder", _rpc_delete_project_folder)
        register_rpc("delete_project_memory", _rpc_delete_project_memory)
        register_rpc("delete_chat_memory", _rpc_delete_chat_memory)
        register_rpc("delete_agent_memory", _rpc_delete_agent_memory)
        register_rpc("cleanup", _rpc_cleanup)
