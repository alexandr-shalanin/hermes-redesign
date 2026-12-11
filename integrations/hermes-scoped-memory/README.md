# Scoped memory for Hermes

Adds three memory scopes without replacing Hermes' built-in `MEMORY.md` / `USER.md`:

| Scope | Key | Holds |
|---|---|---|
| `chat` | session / gateway chat | task state, todos |
| `project` | git root or cwd | decisions, conventions, facts, pitfalls |
| `agent` | profile | stable preferences and insights |

Storage:

- SQLite + FTS5: `$HERMES_HOME/scoped-memory/memory.db`
- Markdown mirror: `$HERMES_HOME/second-brain/`
  - `agents/<profile>/INSIGHTS.md`
  - `projects/<slug>/MEMORY.md`
  - `chats/<chat>.md`

Extraction is asynchronous. Defaults use the same cheap model as the main
assistant, at low reasoning effort:

```json
{
  "extraction_provider": "custom:opencode-console",
  "extraction_model": "opencode-go/deepseek-v4.1-flash",
  "reasoning_effort": "low",
  "extract_every_turns": 5,
  "prefetch_char_budget": 2800
}
```

## Install

```bash
mkdir -p "$HERMES_HOME/plugins/scoped-memory"
cp __init__.py plugin.yaml "$HERMES_HOME/plugins/scoped-memory/"
hermes config set memory.provider scoped-memory
```

Also install the management plugin, which provides retention hooks and the
`hermes scoped-memory` maintenance command:

```bash
mkdir -p "$HERMES_HOME/plugins/scoped-memory-admin"
cp ../hermes-scoped-memory-admin/__init__.py ../hermes-scoped-memory-admin/plugin.yaml \
  "$HERMES_HOME/plugins/scoped-memory-admin/"
hermes plugins enable scoped-memory-admin
```

Restart `hermes serve` / the gateway, then start a new session.

## Deletion

- `session.delete` removes the chat rows, counters and chat mirror.
- `hermes scoped-memory delete-project <path>` removes project memory and the
  projects-table row.
- `hermes scoped-memory delete-agent <profile>` removes agent memory, unless
  the profile shares the `default` agent key (the `mac` profile does).
- `hermes scoped-memory cleanup --all` wipes every scope and mirror.

## Tools

- `scoped_memory_write(scope, content, kind, confidence)`
- `scoped_memory_search(query, scope, limit)`
- `scoped_memory_forget(id)`

The built-in `memory` tool keeps owning `MEMORY.md` / `USER.md`.
