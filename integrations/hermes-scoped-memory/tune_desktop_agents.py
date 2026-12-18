"""Reversible Hermes tuning for messenger agents and the desktop profile template."""

import argparse
from datetime import datetime, timezone
from pathlib import Path
import json
import os
import re
import shutil
import sqlite3
import tempfile

TEMPLATE = "desktop-agent-template"
AGENTS = ("agent", "mia", "bill", "jacob", "kal", "scribe")
MESSENGER_RULES = """## Как общаться
- На простой вопрос отвечай сразу и коротко. Простую задачу выполняй сразу и сообщай результат.
- Вызывай инструменты, когда без них нельзя ответить или выполнить задачу.
- При долгой работе сообщай о значимом результате, блокере или нужном решении. Итог пиши после проверки результата.
- Подробности и формат подбирай по запросу пользователя."""


def set_values(text, section, values):
    match = re.search(rf"^{re.escape(section)}:\s*\n((?: +[^\n]*\n|\n)+)", text, re.M)
    if not match:
        raise ValueError(f"Missing YAML section: {section}")
    body = match.group(1)
    for key, value in values.items():
        pattern = rf"^  {re.escape(key)}:[^\n]*$"
        if re.search(pattern, body, re.M):
            body = re.sub(pattern, f"  {key}: {value}", body, flags=re.M)
        else:
            body = f"  {key}: {value}\n" + body
    return text[:match.start(1)] + body + text[match.end(1):]


def tune_config(text, restore_medium=False):
    text = set_values(text, "compression", {
        "idle_compact_after_seconds": "0",
        "proactive_prune_tokens": "32000",
    })
    if restore_medium and re.search(r'^  reasoning_effort:\s*["\']?low["\']?\s*(?:#.*)?$', text, re.M):
        text = set_values(text, "agent", {"reasoning_effort": '"medium"'})
    return text


def tune_soul(text):
    pattern = r"^## Как общаться\s*\n.*?(?=^## |\Z)"
    if not re.search(pattern, text, flags=re.M | re.S):
        return text
    return re.sub(pattern, lambda _: MESSENGER_RULES + "\n\n", text, flags=re.M | re.S).rstrip() + "\n"


def atomic_write(path, text):
    mode = path.stat().st_mode & 0o777 if path.exists() else 0o600
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as handle:
        temp = Path(handle.name)
        try:
            os.fchmod(handle.fileno(), mode)
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def template_memory(home):
    source = home / "scoped-memory.json"
    values = json.loads(source.read_text()) if source.exists() else {}
    # Blank paths resolve inside each newly cloned profile's HERMES_HOME.
    values.update(db_path="", vault_path="", agent_key="")
    return json.dumps(values, ensure_ascii=False, indent=2) + "\n"


def prepare_template(home, apply):
    p = home / "profiles" / TEMPLATE
    config = p / "config.yaml"
    if not config.is_file():
        print("Template not provisioned; skipping.")
        return
    database = p / "state.db"
    if database.exists():
        with sqlite3.connect(database.as_uri() + "?mode=ro", uri=True) as db:
            if db.execute("SELECT count(*) FROM sessions").fetchone()[0]:
                raise RuntimeError("The template has sessions. Refusing to remove its memory.")

    updated = tune_config(config.read_text(), restore_medium=True)
    if not re.search(r'^  reasoning_effort:\s*["\']?medium["\']?\s*(?:#.*)?$', updated, re.M):
        updated = set_values(updated, "agent", {"reasoning_effort": '"medium"'})
    updated = set_values(updated, "memory", {"provider": "scoped-memory"})
    files = [p / "memories" / name for name in ("USER.md", "MEMORY.md")]
    if apply:
        for path in files:
            # Only the dedicated, unused template's copied memory is removed.
            path.unlink(missing_ok=True)
        atomic_write(config, updated)
        atomic_write(p / "scoped-memory.json", template_memory(home))
    print("Template: private memory defaults; medium reasoning; no copied USER.md or MEMORY.md")


def tune_agents(home, apply):
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    backup = home / "backups" / f"desktop-agent-tuning-{stamp}"
    for name in AGENTS:
        p = home / "profiles" / name
        config = p / "config.yaml"
        if not config.is_file():
            continue
        soul = p / "SOUL.md"
        updates = {
            config: tune_config(config.read_text(), restore_medium=name in ("agent", "mia")),
        }
        if soul.is_file():
            updates[soul] = tune_soul(soul.read_text())
        for path, text in updates.items():
            if text == path.read_text():
                continue
            print(name, path.name, "apply" if apply else "would update")
            if apply:
                backup.mkdir(parents=True, mode=0o700, exist_ok=True)
                target = backup / name / path.name
                target.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
                shutil.copy2(path, target)
                atomic_write(path, text)
    if apply and backup.exists():
        print("Backups:", backup)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--home", type=Path, default=Path.home() / ".hermes")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--template-only", action="store_true")
    args = parser.parse_args()
    home = args.home.expanduser().resolve()
    prepare_template(home, args.apply)
    if not args.template_only:
        tune_agents(home, args.apply)
