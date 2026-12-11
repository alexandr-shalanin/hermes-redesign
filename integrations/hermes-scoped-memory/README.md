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

Free models (`nemotron-3.5-lightning-free`, `mimo-v2.6-flash-free`,
`hy4-flash-free`, `big-pickle`) work and return valid JSON, but on this account
they hit `Free usage limit reached` after a few calls. Set
`extraction_model` in `$HERMES_HOME/scoped-memory.json` if you want to retry a
free model; the fallback stays `opencode-go/deepseek-v4.1-flash` with low effort.

## Install

```bash
mkdir -p "$HERMES_HOME/plugins/scoped-memory"
cp __init__.py plugin.yaml "$HERMES_HOME/plugins/scoped-memory/"
hermes config set memory.provider scoped-memory
```

Restart `hermes serve` / the gateway, then start a new session. Existing
running sessions may need a reload to pick up the provider.

## Tools

- `scoped_memory_write(scope, content, kind, confidence)`
- `scoped_memory_search(query, scope, limit)`
- `scoped_memory_forget(id)`

The built-in `memory` tool keeps owning `MEMORY.md` / `USER.md`.
