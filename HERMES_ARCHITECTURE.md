# Hermes Agent: how it works, and how to build your own Rust client

> **Note:** Design and visuals (look and feel, screens, styling) live in a separate file, `DESIGN_PROMPT.md`. This document covers architecture, protocols, server setup and the build plan only.

A source-checked guide to Hermes's architecture, every remote door it has, the gaps, and a phase-by-phase plan for a fast Tauri v2 + Rust app that drives the Hermes server on your Debian laptop. It is written so another coding AI can use it as a reference doc.

Checked against the Hermes `main` branch, commit `8adc0f9`. Everything here comes from source and docs; Hermes was not run and no endpoint was called. Items that are not confirmed are marked in [Risks and unverified items](#risks-and-unverified-items).

## Contents

- [The short version](#the-short-version)
- [What we got right and wrong earlier](#what-we-got-right-and-wrong-earlier)
- [How Hermes is built](#how-hermes-is-built)
- [The doors into Hermes](#the-doors-into-hermes)
- [API server: every endpoint](#api-server-every-endpoint)
- [Webapp listener: the bigger door](#webapp-listener-the-bigger-door)
- [Gap matrix](#gap-matrix)
- [Recommended approach](#recommended-approach)
- [Plain chat sessions](#plain-chat-sessions)
- [Hermes agents tab](#hermes-agents-tab)
- [Provider management](#provider-management)
- [Secure remote access](#secure-remote-access)
- [Rust app stack](#rust-app-stack)
- [Data flow](#data-flow)
- [Debian server setup](#debian-server-setup)
- [App modules](#app-modules)
- [Build plan](#build-plan)
- [Feature to UI map](#feature-to-ui-map)
- [Risks and unverified items](#risks-and-unverified-items)
- [Sources](#sources)

## The short version

> **You probably do not need to write a server-side bridge.** Hermes already ships two remote doors that a custom app can use. Port 8642 (the API server) is for chat, sessions, runs and scheduled jobs. Port 9120 (the gateway Webapp listener) is for everything else: keys, models, skills, MCP, memory, agents, logs and a full WebSocket protocol. The thing we built so far only used the first door.

1. **Biggest correction:** 8642 alone cannot manage providers, keys, skills, MCP or memory. The Webapp listener on 9120 can, and it is exactly what Hermes's own Desktop app uses.
2. Hermes already has an official Desktop app (Electron, macOS Apple Silicon) with **Settings > Machines > Remote machine**. Install it on the Mac as a free reference and fallback while you build yours.
3. **Recommended build:** Tauri v2 with a UI-free Rust core crate, reusing the `hermes-redesign` React UI. Pure-Rust GUIs are possible later because the core does not depend on the UI.
4. **Plain chat:** run it through Hermes using a dedicated tools-off agent called `chat`. Keys stay on the server, history lives in one place, and the app stays thin.
5. **Agents tab:** Hermes agents are isolated profile folders. Chat with them through `/v1/runs` (approvals, steering, stop) and manage them through the Webapp REST.
6. **Security:** Tailscale, bind to the tailnet IP (never `0.0.0.0`), HTTPS via Tailscale Serve, tokens in the macOS Keychain. Never port-forward 8642 or 9120.
7. **Biggest risks:** the 9120 REST routes are the dashboard's API, not a promised stable contract; the Webapp bundle may be heavy to build on 4 GB RAM; and I read all of this from source and docs, I did not run Hermes. Phase 0 below is a one-evening spike that proves each claim with curl.

## What we got right and wrong earlier

*Checked against the main branch, commit `8adc0f9`.*

| Earlier claim | Verdict | What the source says |
|---|---|---|
| Port 8642, Bearer `API_SERVER_KEY` | Correct | The key is required even on loopback. The server refuses to start if it is missing, shorter than 16 characters, or a placeholder (`api_server.py` `_api_key_passes_startup_guard`, `hermes_cli/auth.py` `has_usable_secret`). Use `openssl rand -hex 32`. |
| `API_SERVER_ENABLED` / `API_SERVER_KEY` / `API_SERVER_HOST` in `~/.hermes/.env` | Correct | You can also put them in `config.yaml` under `gateway.api_server` (`enabled`, `port`, `host`, `key`, `cors_origins`, `model_name`, `max_concurrent_runs`). Env vars win. A network-accessible bind with `terminal.backend: local` logs a warning, because anyone holding the key can run commands as the server user. |
| Then run `hermes gateway` | Needs fixing | `hermes gateway` is a command group: `run` (foreground), `install`, `start`, `stop`, `restart`, `status`. Use `hermes gateway run` to test, and `hermes gateway install` plus `start` for a service. What a bare `hermes gateway` does is not stated in the docs read for this guide. |
| `/v1/chat/completions` SSE with `hermes.tool.progress` | Correct | Named SSE event `hermes.tool.progress` (turn off with `gateway.platforms.api_server.tool_progress_events: false`). Thinking arrives as `delta.reasoning_content`. Finish reasons now include `cancelled`, `error` and `length`. |
| `X-Hermes-Session-Id` / `X-Hermes-Session-Key` | Changed | Session-Id may only name sessions the API server owns. Naming a CLI, TUI, Desktop, ACP or messaging session returns `409 permission_denied`. Session-Key (max 256 chars) only scopes long-term memory; it is not a chat id. |
| `/v1/models` lists the models | Incomplete | It only returns one alias (`hermes-agent`, or the agent's name). The real picker is `GET /api/model/options`. A bare `model` on the OpenAI endpoints is ignored unless you send `provider` too, or set `gateway.platforms.api_server.direct_model_requests: true`. |
| `/health` | Correct | Also `/v1/health`, plus an authenticated `/health/detailed`. |
| API server is only for chat | Outdated | It also has sessions CRUD, runs with approvals, scheduled-jobs CRUD, skills and toolsets lists, and `/v1/capabilities` for feature detection. |
| Old dashboard on 9119 | Deprecated | `hermes dashboard` and `hermes serve` are marked deprecated and slated for removal. The gateway Webapp (`hermes webapp`, port 9120) replaces them. |

## How Hermes is built

*Sources: architecture and profiles docs, session-storage, which-file-does-what, gateway-internals.*

Think of Hermes as one Python agent loop (`AIAgent`) wearing different outfits. The terminal chat, the Desktop app, the API server, the editors' ACP mode and Telegram all drive the same loop. They differ only in how they talk to it.

| Piece | What it is | What matters for your app |
|---|---|---|
| Agent loop | One turn: model call, tool calls, results, repeat until done. | Every surface runs the same core, so behaviour is consistent. |
| CLI / TUI | Terminal chat (`hermes chat`, `hermes --tui`). | These are now clients of the gateway too, not separate engines. |
| Gateway | The long-running process (`hermes gateway run`). It owns sessions, runs messaging adapters, the cron scheduler, the API server and the Webapp listener. | It is the only writer of canonical sessions. Talk to it, never write its files yourself. |
| API server | A gateway adapter (aiohttp) on port 8642. | OpenAI-compatible plus Hermes-native sessions, runs and jobs. |
| Webapp listener | The gateway's own HTTP and WebSocket listener on port 9120. | Dashboard REST under `/api/*` and the JSON-RPC socket at `/api/ws`. |
| Agent (formerly profile) | A separate Hermes home folder with its own config, keys, memory, skills, sessions, cron and state.db. | Your Agents tab is a UI over these. Never point two processes at one home. |
| Subagents | Child assistants spawned by `delegate_task`. | Surface as `subagent.start` and `subagent.complete` events. |
| Memory | `memories/MEMORY.md` and `USER.md`, frozen into the prompt at session start; optional external providers. | Edits show up in the next session, not the current one. |
| Skills | Folders under `skills/`, toggled and installed from a hub. | Manage through REST or WS, not by touching files. |
| Tools and toolsets | Tool groups enabled per platform with `platform_toolsets.<platform>`; MCP servers live in `mcp_servers`. | An explicit empty list means no tools, which is how we get a plain-chat agent. |
| Cron / jobs | Scheduled agent runs with a delivery target. | CRUD over `/api/jobs` (8642) or `/api/cron/jobs` (9120). |
| Messaging platforms | Telegram, Discord, Slack and more through the gateway. | Credentials in `.env`, enabled flags in `config.yaml`; the Webapp REST has forms for them. |

**Where things live on disk:**

| Item | Location |
|---|---|
| Home folder | `~/.hermes` for the default agent, `~/.hermes/profiles/<name>/` for others |
| Settings (no secrets) | `config.yaml` |
| Secrets | `.env`, for example `OPENCODE_GO_API_KEY` for provider `opencode-go` |
| OAuth logins | `auth.json` |
| Chats | `state.db` (SQLite with full-text search); `response_store.db` for the Responses API |
| Identity and memory | `SOUL.md`, `memories/MEMORY.md`, `memories/USER.md` |
| Provider settings | `model: {provider, default, base_url, api_mode}`, a `providers:` dict for custom endpoints, `auxiliary:`, `fallback_providers` |
| Webapp settings | `webapp: {enabled, host, port, public_url}` |

## The doors into Hermes

| Door | Transport | Auth | Covers | Verdict |
|---|---|---|---|---|
| API server, port 8642 | HTTP + SSE | Bearer `API_SERVER_KEY` | Chat, sessions, runs, jobs, read-only skills and toolsets, model picker data | Use for chat |
| Webapp listener, port 9120 | HTTP REST + WebSocket JSON-RPC at `/api/ws` | Session token, password, Nous OAuth or OIDC | Config, keys, providers, skills, MCP, memory, agents, cron, messaging, logs, files, plus the full chat protocol | Use for management |
| ACP, `hermes acp` | JSON-RPC over stdio | Whatever started the process | Editor-style sessions, tool calls, approvals, diffs | Not needed |
| SSH and the CLI | `ssh host hermes ...` | SSH key | Everything the CLI can do, including `hermes gateway tickets` for SSH clients | Fallback only |
| Old dashboard / serve, port 9119 | HTTP | Session token | Same REST as 9120 | Deprecated |

"Programmatic Integration" in the docs names exactly three protocols (ACP, the TUI-gateway JSON-RPC, the API server) and says: want every Hermes feature in a custom desktop host, use the gateway JSON-RPC. That is the same socket Hermes Desktop uses.

## API server: every endpoint

*From `_http_route_table` in `gateway/platforms/api_server.py` and `api_server_runs.py`. Every route is also mirrored under `/p/<agent>/` when multi-agent routing is on, with that agent's own key.*

| Method and path | What it does | Notes |
|---|---|---|
| `GET /health`, `/v1/health` | Liveness probe | No auth. |
| `GET /health/detailed` | Readiness: config, state db, model, disk, runs | Authenticated. Counts only, no secrets. |
| `GET /v1/capabilities` | Feature flags and endpoint list | Use it to detect what this Hermes version supports. |
| `GET /v1/models` | One alias for the agent | Not the real model list. |
| `GET /api/model/options` | Providers, curated models, pricing, capability hints | Add `?refresh=1` to re-probe custom endpoints. |
| `GET /v1/skills` | Installed skills (name, description, category) | Read-only. |
| `GET /v1/toolsets` | Toolsets for the api_server platform with tool lists | Read-only. |
| `GET, POST /api/sessions` | List (`limit`, `offset`, `source`, `include_children`) or create empty | These are sessions owned by the API server. |
| `GET, PATCH, DELETE /api/sessions/{id}` | Read, rename or end, delete | `PATCH` takes `title` or `end_reason`. |
| `GET /api/sessions/{id}/messages` | History | `include_compacted`, `inline_images=false` (small payloads over a network). |
| `GET /api/sessions/{id}/messages/{message_id}` | One message | - |
| `POST /api/sessions/{id}/fork` | Branch a session | Same as CLI `/branch`. |
| `POST /api/sessions/{id}/chat` | One synchronous turn | Accepts `model`, `provider`, `model_options`, images. |
| `POST /api/sessions/{id}/chat/stream` | SSE turn | Events: `assistant.delta`, `assistant.commentary`, `tool.started`, `tool.completed`, `tool.failed`, then `run.completed`, `run.failed` or `run.cancelled`. |
| `POST /api/sessions/{id}/model` | Lock a model for the session | Beats per-request model. |
| `POST /v1/chat/completions` | OpenAI chat format, streaming | Sends `hermes.tool.progress` events; supports `Idempotency-Key`. |
| `POST /v1/responses`; `GET, DELETE /v1/responses/{id}` | OpenAI Responses format with `previous_response_id` or `conversation` | Stored in `response_store.db`. |
| `POST /v1/runs` | Start a run, returns `run_id` with 202 | `input`, `session_id`, `instructions`, `conversation_history`, `Idempotency-Key`. |
| `GET /v1/runs/{id}` | Poll status, output, usage, runtime | Statuses include `running`, `waiting_for_approval`, `completed`, `failed`, `cancelled`, `interrupted`, `unknown`. |
| `GET /v1/runs/{id}/events` | SSE: `message.delta`, `tool.started`, `tool.completed`, `subagent.*`, `approval.request`, `run.*` | Keepalive comment every 10 s; skip lines starting with a colon. |
| `POST /v1/runs/{id}/approval`, `/clarify` | Answer approval or clarify prompts | Send the exact `request_id` and `execution_generation` from the run status. |
| `POST /v1/runs/{id}/steer`, `/stop`, `/resolve-unknown` | Guide a live run, stop it, acknowledge a restart-lost run | Steer only works while status is `running`. |
| `GET, POST /api/jobs`; `GET, PATCH, DELETE /api/jobs/{id}` | Scheduled jobs CRUD | Same shape as `hermes cron`. |
| `POST /api/jobs/{id}/pause`, `/resume`, `/run` | Pause, resume or trigger now | - |

Not for you: `/api/platforms/{platform}/events` (inbound webhooks), `/api/cron/fire` (hosted cron), `/v1/room-members/*` (hosted rooms). Limits worth knowing: no file uploads (images only), 10 concurrent runs by default (HTTP 429 beyond that), and sessions owned by other surfaces cannot be driven from here.

## Webapp listener: the bigger door

*Routers in `hermes_cli/web_routers/*.py`, mounted on the gateway when `webapp.enabled` is true. Docs: `web-dashboard.md`, `desktop.md`, `webapp-auth.md`.*

| Family | Example routes | What it covers |
|---|---|---|
| Config and keys | `GET, PUT /api/config`; `/api/config/schema`; `GET, PUT, DELETE /api/env`; `POST /api/env/reveal`; `/api/config/raw` | Every `config.yaml` field as a form schema; `.env` keys with redacted previews |
| Models and providers | `GET /api/model/options`, `/api/model/info`, `/api/model/auxiliary`; `POST /api/model/set`; `/api/providers/custom-endpoints` (+activate, validate); `POST /api/providers/validate`; `/api/providers/oauth/*`; `/api/credentials/pool` | Pick main and auxiliary models, add custom endpoints, validate keys, OAuth logins, rotating key pools |
| Sessions | `GET /api/sessions`, `/api/sessions/search`; `GET /api/sessions/{id}/messages`, `/timeline`; DELETE; bulk-delete; stats | Browse and search everything, any source |
| Skills and tools | `GET /api/skills`; `PUT /api/skills/toggle`; `GET, PUT /api/skills/content`; `POST /api/skills`; `/api/tools/toolsets/*`; `PUT /api/tools/terminal/backend` | Enable, edit and create skills; toolset setup; terminal backend |
| MCP | `/api/mcp/servers` (+test, enabled, tools, auth); `/api/mcp/catalog` | Add, test, toggle MCP servers, OAuth for them |
| Memory | `GET /api/memory`; `PUT /api/memory/provider`; `POST /api/memory/reset`; `/api/learning/graph` and `/node` | Memory provider and the memory graph |
| Agents (profiles) | `GET, POST /api/profiles`; `PATCH, DELETE /api/profiles/{name}`; `/soul`; `/description`; `/model`; export and import | Create, rename, delete, edit `SOUL.md` and model per agent |
| Cron | `/api/cron/jobs` (+pause, resume, trigger, cancel, runs); `/api/cron/delivery-targets`; blueprints | Richer than `/api/jobs`: run history and delivery targets |
| Messaging | `/api/messaging/platforms`; `/api/pairing`; `/api/webhooks` | Connect Telegram and friends, pairing codes, webhooks |
| Operations | `GET /api/status`, `/api/logs`, `/api/analytics/usage`, `/api/system/stats`; `POST /api/gateway/start`, `stop`, `restart`; `/api/hermes/update`; `/api/ops/doctor`, `backup` | Health, logs, cost analytics, restart, update, backup |
| Files | `/api/files`, `/api/fs/*` | Browse and edit files on the server |
| Local models | `/api/local-models/*` | Hermes's own local model runtime and downloads |

The same listener serves the WebSocket `/api/ws`, protocol `hermes-gateway-v1`. The contract file `apps/shared/src/gateway-contract.openrpc.json` lists 268 methods. The gateway answers 120 of them directly (`session.create`, `session.resume`, `session.list`, `session.history`, `prompt.submit`, `prompt.steer`, `session.interrupt`, `approval.respond`, `clarify.respond`, `config.get` and `set`, `model.options`, `cron.submit`, `reload.env`, `reload.mcp`, `skills.reload`, `subagent.list` and more). 162 older handlers cover `model.save_key`, `mcp.servers.*`, `skills.manage`, `tools.configure`, `profiles.*`, `projects.*`, and others. 16 are refused with `-32601`. **Build on the first group.**

| Topic | Detail |
|---|---|
| Auth: session token | Set `HERMES_DASHBOARD_SESSION_TOKEN` in `.env`. REST accepts `Authorization: Bearer` or `X-Hermes-Session-Token`; the WebSocket accepts `/api/ws?token=`. One token, full access. |
| Auth: others | Username and password (`hermes webapp password`), Nous OAuth (`hermes webapp register`), self-hosted OIDC. Any non-loopback bind forces one of them; there is no unauthenticated remote mode. |
| Single-use tickets | Desktop's native sign-in swaps for one-shot WebSocket tickets; over SSH use `hermes gateway tickets --serve --json` (`gateway-ssh-clients.md`). |
| Reference client | `apps/shared` holds the TypeScript `GatewayClient` used by the Ink TUI and Desktop. Port its logic to Rust. |

## Gap matrix

*"Yes" means reachable remotely today. The last column is the cleanest cover.*

| Hermes feature | API server 8642 | Webapp 9120 | Cleanest way |
|---|---|---|---|
| Streaming chat with tool events | Yes | Yes (WS) | 8642 session chat stream or runs events |
| Sessions: list, rename, delete, fork, history | Yes | Yes | 8642 for chat sessions, 9120 for search and bulk |
| Approvals, steer, stop | Yes (runs) | Yes (WS) | 8642 `/v1/runs` |
| Model picker data | Read | Read | `GET /api/model/options` |
| Switch default model or provider | No | Yes | `POST /api/model/set` (per request override works on 8642) |
| Provider API keys in `.env` | No | Yes | `GET, PUT, DELETE /api/env` |
| Custom endpoints (`base_url`) | No | Yes | `/api/providers/custom-endpoints` |
| Credential pools, OAuth logins | No | Yes | `/api/credentials/pool`, `/api/providers/oauth` |
| List skills | Read | Yes | `GET /api/skills` |
| Install, toggle, edit skills | No | Yes | `/api/skills`, WS `skills.manage` |
| Enable toolsets | Read | Yes | `/api/tools/toolsets/{name}` |
| MCP servers | No | Yes | `/api/mcp/servers` |
| Memory entries and provider | No | Partly | `/api/memory`, `/api/learning/*`; fall back to the memory tool in chat |
| SOUL.md and agent model | No | Yes | `/api/profiles/{name}/soul` |
| Agents: create, delete, list | No | Yes | `/api/profiles` |
| Cron jobs | Yes | Yes | 9120 for run history, 8642 for simple CRUD |
| Messaging platform setup | No | Yes | `/api/messaging/platforms` |
| Logs, analytics, doctor, backup | No | Yes | `/api/logs`, `/api/analytics/usage`, `/api/ops/*` |
| Restart gateway, update Hermes | No | Yes | `/api/gateway/restart`, `/api/hermes/update` |
| Raw `config.yaml` edit | No | Yes | `/api/config/raw` (guard with `/api/config/issues`) |
| Terminal, files on the server | No | Yes | `/api/fs/*`; terminal is a PTY socket, add last |
| Voice, pets, kanban, git review | No | Mostly | Out of scope for v1; WS methods exist |

## Recommended approach

| Option | Coverage | Effort | Fragility | Verdict |
|---|---|---|---|---|
| A. 8642 only, plus SSH for gaps | Chat yes, management via fragile CLI scraping | Low at first, painful later | High: parsing CLI text | No |
| B. 8642 for chat and runs, 9120 REST for management, WS later | Nearly everything | Medium | Medium: dashboard routes can change between versions | **Recommended** |
| C. Custom companion daemon reading and writing `~/.hermes` | Whatever you build | High | High: races with the gateway, which is the single writer of `state.db`; redaction and validation logic to rebuild | Avoid |
| D. ACP over SSH | Chat-style sessions only | Medium | Low | Skip |

> **Do this: option B, with a thin escape hatch.** Keep one Rust module (`ssh_fallback`) that can run `hermes` commands over SSH for anything the REST does not cover, such as `hermes backup` or a one-off `hermes config set`. Do not build option C unless Phase 0 proves a real hole. Everything it would do already exists as an endpoint, with Hermes's own validation behind it.

**Why two ports:** the API server is the documented, versioned surface (it advertises itself at `/v1/capabilities`). The 9120 REST is richer but is the dashboard's own API. Using the stable door for the hot path (chat) and the rich door for settings limits the blast radius when a dashboard route moves. Pin the Hermes version on the server and update on purpose.

## Plain chat sessions

| Topic | Through Hermes, tools off | Straight from the app to the provider |
|---|---|---|
| Keys | Stay on the server in `.env` | Must be copied to the Mac keychain |
| History | One source of truth in `state.db`, same list from any device | Local SQLite only; you build sync |
| Provider quirks | Hermes already handles OpenAI, Anthropic, OpenCode Go and about 40 more, with fallback and credential pools | You write and maintain adapters in Rust for each wire format |
| Model picker | `GET /api/model/options`, then send `model` and `provider` per request | You maintain the model lists and pricing |
| Extra overhead | Hermes system prompt tokens and one network hop | None |
| Works when the server is off | No | Yes, for cloud providers |

> **Recommendation: through Hermes, using a dedicated `chat` agent with no tools.** Create a second agent named `chat`. Its config says `platform_toolsets.api_server: []`, and the source confirms an explicitly empty list means zero toolsets (`tools/toolsets.py` `_get_platform_tools`). Give it a short `SOUL.md` so it behaves like a normal assistant. Add a direct-to-provider mode only later, if you want offline or the lowest latency.

```bash
# on the server
hermes profile create chat            # copies keys and model from the current agent

# ~/.hermes/profiles/chat/config.yaml
platform_toolsets:
  api_server: []

# ~/.hermes/profiles/chat/.env   (needed when multi-agent routing serves /p/chat/)
API_SERVER_KEY=<third random secret>
```

**Chat flow:**

1. **New chat.** `POST /p/chat/api/sessions`, keep the returned id.
2. **Send a message.** `POST /p/chat/api/sessions/{id}/chat/stream` with `input`, `model`, `provider` and optional `model_options`. Render `assistant.delta` chunks as they arrive.
3. **History list.** `GET /p/chat/api/sessions` with `limit` and `offset`. Titles are set by Hermes or by `PATCH` when the user renames.
4. **Rename, delete, fork.** `PATCH`, `DELETE` and `POST .../fork` on the session.
5. **Open an old chat.** `GET .../messages?inline_images=false`. Cache the result in local SQLite for instant open; the server stays the source of truth.
6. **Model picker.** Call `GET /api/model/options` at connect and on refresh. A choice per chat is `POST .../model`; a per-message choice is the `model` and `provider` fields.

**Sync story:** there is none to build. Every device that talks to this server sees the same sessions. The app's local SQLite is only a read cache, drafts and UI preferences. Unverified: the exact session list field names (updated time, preview); capture them in Phase 0.

## Hermes agents tab

An agent is a Hermes home folder, so the tab is: list agents, open one, chat with it, tweak it. Hermes Desktop also has a roster with avatars, a permanent Bot Chat per agent, group chats and agent-to-agent messages. Skip groups and bot relay in v1.

| Agent feature | How the app does it |
|---|---|
| List and create agents | `GET, POST /api/profiles` on 9120 (or WS `profiles.list`, `profiles.create`) |
| Chat with an agent | `POST /p/<agent>/v1/runs` with a `session_id`, then `GET .../events`. Needs that agent's own `API_SERVER_KEY`. |
| Tool cards, thinking, subagents | Render `tool.started`, `tool.completed`, `message.delta`, `subagent.start` and `subagent.complete` from the events stream |
| Approvals for dangerous commands | `approval.request` event, then `POST .../approval` with `request_id`, `execution_generation` and choice `once` or `deny` |
| Steer or stop a live run | `POST .../steer` and `.../stop` |
| Edit SOUL.md, model, description | `PUT /api/profiles/{name}/soul`, `/model`, `/description` |
| Per-agent skills, MCP, memory, cron | Same REST as the default agent, scoped with `?profile=<name>` |
| Long-term memory scope | Send `X-Hermes-Session-Key` per agent chat so memory does not mix |

**Unattended mode matters:** on `api_server`, dangerous commands are blocked instantly unless the client can answer the approval card, which `/v1/runs` and streaming completions can. That is one more reason to use runs for agents.

## Provider management

*Sources: `configuring-models.md`, `integrations/providers.md`, `environment-variables.md`, `web_routers/config_env.py`, `web_routers/models.py`.*

| What | Where Hermes keeps it | App action |
|---|---|---|
| Main model | `config.yaml` `model: {provider, default, base_url, api_mode}` | `POST /api/model/set` with `scope: main`, `provider`, `model` |
| Auxiliary models (compression, vision, titles) | `config.yaml` `auxiliary.<task>` | `GET /api/model/auxiliary`, `POST /api/model/set` with `scope: auxiliary` |
| API keys | `.env`, for example `OPENCODE_GO_API_KEY` (provider `opencode-go`) or `OPENCODE_ZEN_API_KEY` | `PUT /api/env`; `GET` returns redacted previews; reveal needs `POST /api/env/reveal` |
| Custom OpenAI-compatible endpoints | `config.yaml` `providers:` dict (legacy `custom_providers:` list is migrated) | `POST /api/providers/custom-endpoints`, validate first, then activate |
| Key health check | n/a | `POST /api/providers/validate` |
| Fallback chain, key rotation | `fallback_providers`, credential pool | `/api/credentials/pool`; fallback via config `PUT` |
| OAuth providers | `auth.json` | `/api/providers/oauth/{id}/start`, poll, submit |

| Topic | Detail |
|---|---|
| When it takes effect | New sessions only. A running chat keeps its model; swap mid-chat with `/model` or the per-request `model` and `provider` fields. `hermes gateway restart` forces all sessions. The WS also has `reload.env` and `reload.mcp`. |
| Cache cost | Switching models mid-conversation resets the prompt cache; warn the user in the UI. |
| Safe editing rules | Validate before save. Treat key fields as write-only. Never log request bodies. Ask for confirmation on delete and on switching the default. Run a backup (`POST /api/ops/backup`) before bulk changes. Show config issues from `/api/config/issues` after a save. |
| Your OpenCode Go key | Provider `opencode-go`, relay `opencode.ai/zen/go/v1`, key in `OPENCODE_GO_API_KEY`. Pick the model id from `/api/model/options` rather than typing it. |
| Your local model | The Debian laptop cannot do heavy inference. If the model runs on the Mac (LM Studio or Ollama), add it as a custom endpoint whose `base_url` is the Mac's tailnet address. Unverified: whether the server's built-in local-models runtime works without AVX; test with `hermes doctor`. |

## Secure remote access

*Sources: `webapp-auth.md`, `desktop.md` (Transport security), `security.md`, `api-server.md`.*

| Choice | Verdict | Why |
|---|---|---|
| Port-forward 8642 or 9120 to the internet | **Never** | The token grants command execution as the server user. |
| Plain LAN, http | Home only | Fine on trusted Wi-Fi, but the token travels in clear text and browsers disable some features on http. |
| Tailscale with the server bound to its 100.x address | **Recommended** | WireGuard-encrypted, works away from home, nothing exposed on the LAN. |
| Tailscale Serve for HTTPS | Add it | Real certificate and wss://. Set `webapp.public_url` to the https address (the docs name Tailscale Serve for this). Check `tailscale serve --help` for the current syntax. |
| Binding to `0.0.0.0` | Avoid | Also listens on the LAN. Bind to the tailnet IP instead; the docs allow one literal IP for `webapp.host`. |
| SSH tunnel to 127.0.0.1 | Good backup | No gate needed on loopback; works anywhere SSH works. |

- Make separate secrets with `openssl rand -hex 32`: `API_SERVER_KEY`, `HERMES_DASHBOARD_SESSION_TOKEN`, and one per extra agent that is served under `/p/<agent>/`.
- Store them on the Mac with the `keyring` crate (macOS Keychain), never in a config file or the SQLite cache.
- Allow only the `tailscale0` interface in ufw, and keep SSH open from your home LAN.
- Consider `approvals.mode: manual` and `terminal.backend: docker`. Hermes itself warns when a network-reachable server uses the unsandboxed local terminal. Docker costs RAM on a 4 GB box, so decide after measuring.
- Rotate tokens by editing `.env` and restarting the gateway; the app should offer an "Update token" button.

## Rust app stack

| Option | Look and feel | Fit for this app | Verdict |
|---|---|---|---|
| Tauri v2 + Rust core + React (`hermes-redesign`) | Best: your existing design, CSS, streaming markdown, code highlighting | Fastest path; Rust owns networking, keys and cache | **Recommended** |
| Dioxus 0.7 (desktop uses a webview) | Same as above, but rewrite the UI in Rust RSX | Throws away the React UI for little gain | Maybe later |
| GPUI (Zed's toolkit, 0.2.x) | Excellent on macOS, GPU rendered | You write markdown, text input and virtual lists yourself; API still moving | Not for v1 |
| Iced 0.14 | Decent, styling is work | Rich text and markdown are DIY | No |
| egui 0.38 | Utilitarian, immediate mode | Hard to make look like Grok Bot | No |
| Slint 1.19 | Polished, declarative | Separate language and licence terms to check; chat rendering is DIY | No for v1 |

"Fast and beautiful" here mostly means: instant typing, smooth streaming, no jank scrolling a long chat. A WKWebView on Apple Silicon handles that well, and the model's tokens-per-second is the real limit. The key design rule is that **all Hermes protocol code lives in a UI-free Rust crate**. If you later want GPUI, you swap the front end and keep the core. Crate versions below are from crates.io on 9 Dec 2026.

| Need | Crate | Note |
|---|---|---|
| Async runtime | `tokio` | - |
| HTTP and SSE | `reqwest` (rustls) with its `bytes_stream` | An SSE parser is about 30 lines. `reqwest-eventsource` 0.6.0 (2024) and `eventsource-stream` 0.2.3 (2022) exist but are old, so hand-rolling is a fair choice. |
| WebSocket | `tokio-tungstenite` 0.30 | For `/api/ws` later. |
| JSON | `serde`, `serde_json` | Consider generating types from `gateway-contract.openrpc.json`. |
| Keychain | `keyring` 4.2 | Enable the macOS native backend feature. |
| Local cache | `rusqlite` 0.43 (bundled) | Read cache and drafts only. |
| Errors and logs | `thiserror`, `tracing` | Redact tokens in logs. |
| App shell | `tauri` 2.x | Use `tauri::ipc::Channel` to push stream chunks to the UI. |
| ACP, if ever | `agent-client-protocol` 5.7 | Only if you add the editor-style path. |

## Data flow

Components (from the page's diagram; node details are in brackets):

```mermaid
flowchart LR
  UI["React UI<br/>(hermes-redesign inside Tauri on the Mac)"]
  CORE["Rust core<br/>(reqwest, tokio, keyring, rusqlite)"]
  TS["Tailscale<br/>(encrypted tunnel, HTTPS via Serve)"]
  API["API server :8642<br/>(chat, sessions, runs, jobs)"]
  WEB["Webapp listener :9120<br/>(config, keys, skills, MCP, agents, WS)"]
  AG["Agent loop<br/>(one per agent, tools per platform)"]
  HOME[("~/.hermes<br/>(config.yaml, .env, state.db, skills, memories)")]
  LLM["Providers<br/>(OpenCode Go and others)"]

  UI -->|invoke and channel| CORE
  CORE -->|HTTPS, tokens| TS
  TS -->|Bearer key| API
  TS -->|session token| WEB
  API --> AG
  WEB --> AG
  WEB -->|validated writes| HOME
  AG --> HOME
  AG --> LLM
```

One chat turn:

```mermaid
sequenceDiagram
  participant UI as UI
  participant CORE as Rust core
  participant API as API server
  participant AG as Agent
  participant LLM as Provider

  UI->>CORE: send(text, model)
  CORE->>API: POST /p/chat/api/sessions/{id}/chat/stream
  API->>AG: start turn, save to state.db
  AG->>LLM: stream request
  LLM-->>AG: tokens
  API-->>CORE: SSE assistant.delta ...
  CORE-->>UI: Channel chunks
  Note over API: run.completed ends the stream; the UI refreshes the session list
```

The same diagram as Mermaid, as shown on the page, so a coding agent can paste it into a design doc:

```mermaid
flowchart LR
  UI[React UI in Tauri] --> CORE[Rust core crate]
  CORE -->|HTTPS + Bearer key| API[API server 8642]
  CORE -->|HTTPS + session token| WEB[Webapp listener 9120]
  API --> AG[Agent loop per agent]
  WEB --> AG
  WEB -->|validated writes| HOME[(~/.hermes)]
  AG --> HOME
  AG --> LLM[Providers: OpenCode Go etc.]
  CORE --> CACHE[(local SQLite cache)]
  CORE --> KC[(macOS Keychain)]
```

## Debian server setup

*Run on the server as your normal user. The Hermes installer URL is the one in the installation docs.*

1. **Install and sanity-check Hermes.** Skip if done. Run `hermes doctor` and read its warnings, especially anything about CPU features.
2. **Pick the provider and model.** `hermes model`, choose `opencode-go`, paste the key. It lands in `.env` as `OPENCODE_GO_API_KEY`.
3. **Install Tailscale on the server and the Mac.** Log both into the same tailnet, then note the server's 100.x address.
4. **Generate three secrets.** Run `openssl rand -hex 32` three times: API key, dashboard token, chat-agent key.
5. **Edit `~/.hermes/.env` and `config.yaml`.** See the block below. Bind both listeners to the Tailscale IP, not `0.0.0.0`.
6. **Install the gateway as a service.** Enable linger so it survives logout, install, start, then check status.
7. **Lock the firewall.** Only the `tailscale0` interface and SSH from your home network.
8. **Create the chat agent.** As in [Plain chat sessions](#plain-chat-sessions), then restart the gateway.
9. **Smoke-test from the Mac with curl.** All three checks at the end of the block must pass before any Rust is written.

```bash
# 1-2. Hermes
curl -fsSL https://hermesagent.com/install.sh | bash
hermes doctor
hermes model

# 3. Tailscale (server)
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
tailscale ip -4                       # your 100.x.y.z

# 4. secrets (run three times)
openssl rand -hex 32

# 5. ~/.hermes/.env
API_SERVER_ENABLED=true
API_SERVER_HOST=100.x.y.z
API_SERVER_PORT=8642
API_SERVER_KEY=<64 hex chars>
HERMES_DASHBOARD_SESSION_TOKEN=<different 64 hex chars>

# 5. ~/.hermes/config.yaml  (add)
webapp:
  enabled: true
  host: 100.x.y.z
  port: 9120

# 6. service
sudo loginctl enable-linger $USER
hermes gateway install --start-on-login
hermes gateway start
hermes gateway status
hermes webapp --status

# 7. firewall
sudo apt install ufw
sudo ufw default deny incoming
sudo ufw allow from 192.168.0.0/16 to any port 22 proto tcp   # adjust to your LAN
sudo ufw allow in on tailscale0
sudo ufw enable

# 9. smoke tests, from the Mac
curl -s http://100.x.y.z:9120/api/status | jq '.auth_required, .auth_providers'      # true, ["session-token"]
curl -s -H "Authorization: Bearer $DASH_TOKEN" http://100.x.y.z:9120/api/model/options | jq .
curl -s -H "Authorization: Bearer $API_KEY" http://100.x.y.z:8642/v1/capabilities | jq .
curl -s http://100.x.y.z:9120/openapi.json | head                                    # may or may not exist
```

> **Watch the RAM.** `hermes webapp` builds a web bundle with Node and pnpm the first time, and the docs say `hermes update` rebuilds it. On 4 GB that may be slow or fail. I could not confirm whether the REST and WebSocket listener work without the bundle. If the build is a problem, try `hermes webapp --build-only` with a swap file, or build on another machine; this is the first thing Phase 0 must settle.

## App modules

| Module | Lives in | Job | Hermes surface |
|---|---|---|---|
| `connection` | Rust core | Saved servers, token in Keychain, health, capability detection, reconnect with backoff | `/health`, `/v1/capabilities`, `/api/status` |
| `sse` | Rust core | Parse SSE (skip keepalive comments), cancel on drop | `chat/stream`, `runs/events` |
| `chat` | Rust core | Sessions list, create, rename, delete, fork, stream turn, model override | `/api/sessions/*` |
| `runs` | Rust core | Agent runs, tool events, approvals, steer, stop, idempotency keys | `/v1/runs/*` |
| `models` | Rust core | Picker data, per-chat model, set default | `/api/model/options`, `/api/model/set` |
| `providers` | Rust core | Keys, custom endpoints, validation, pools, OAuth | `/api/env`, `/api/providers/*` |
| `agents` | Rust core | List, create, edit SOUL, route chats to `/p/<agent>/` | `/api/profiles/*` |
| `capabilities` | Rust core | Skills, toolsets, MCP, memory, cron, messaging | `/api/skills`, `/api/mcp/*`, `/api/memory`, `/api/cron/*` |
| `admin` | Rust core | Logs, usage analytics, restart, update, backup | `/api/logs`, `/api/analytics/*`, `/api/ops/*` |
| `ws` | Rust core (later) | `hermes-gateway-v1` client: resume in-flight turns, rewind, richer approvals | `/api/ws` |
| `cache` | Rust core | SQLite read cache, drafts, UI prefs | none |
| `ssh_fallback` | Rust core | Run a `hermes` command over SSH for gaps | `ssh`, `hermes` CLI |
| `ui` | React in Tauri | Chat, Agents, Providers, Capabilities, Settings; dark theme; mascots | via Tauri commands and Channels |

## Build plan

*Time estimates are rough guesses for one person working with coding agents.*

1. **Phase 0: spike on the server (1 to 2 evenings).** Do the setup above. Use curl to capture real request and response JSON for every endpoint in the feature map. Save them as fixtures. Download `gateway-contract.openrpc.json`. Answer the open questions in the risks table. Output: a `docs/contract` folder in the repo.
2. **Phase 1: connect and chat (about 1 week).** Rust core with `connection`, `sse` and `chat`. Wire the existing React UI to real data instead of mock mode. Streaming, stop, error states. Exit test: a chat survives an app restart and shows in the server's session list.
3. **Phase 2: sessions and models (3 to 4 days).** History sidebar with search, rename, delete, fork, local cache, model picker with per-chat override.
4. **Phase 3: providers (4 to 5 days).** Keys, custom endpoints, validate, set default, auxiliary models, credential pool. Backup-before-change and config-issues display.
5. **Phase 4: Agents tab (1 week).** Agent list and create, per-agent chat through runs, tool cards, approvals, steer and stop, SOUL editor.
6. **Phase 5: capabilities (1 to 2 weeks).** Skills, toolsets, MCP, memory, cron, messaging, logs and analytics. One screen per area, built from the REST schemas.
7. **Phase 6: polish and hardening.** Notifications for finished runs, offline read mode, WebSocket client for resume and rewind, token rotation, Tailscale status check, signed builds and auto-update. Optional direct-to-provider chat mode.

| Topic | Guidance |
|---|---|
| Working with coding agents | Give each agent one phase, the fixtures from Phase 0, and the OpenRPC file. Ask for contract tests that replay the fixtures and a mock server so the UI works without Hermes. |
| Guardrails to tell them | Never write into `~/.hermes` by hand. Never log tokens or key values. Treat unknown JSON fields as ignorable. Feature-detect with `/v1/capabilities` and `runtime.describe` instead of assuming a version. |
| Meanwhile | Install the official Hermes Desktop on the Mac and add the server under **Settings > Machines > Remote machine**. Use it to see how each feature is meant to behave. |

## Feature to UI map

| Hermes feature | Reached through | Where in the app | Phase |
|---|---|---|---|
| Chat streaming | `/api/sessions/{id}/chat/stream` | Chat tab | 1 |
| Stop generation | `/v1/runs/{id}/stop` (runs) or close the stream | Composer button | 1 |
| Thinking blocks | `delta.reasoning_content`, `message.delta` | Collapsible block | 1 |
| Images in prompts | image parts on chat endpoints | Composer attach | 2 |
| History, search | `/api/sessions`, `/api/sessions/search` | Sidebar | 2 |
| Rename, delete, fork | `PATCH`, `DELETE`, `fork` | Row menu | 2 |
| Model and reasoning picker | `/api/model/options`, `model_options` | Composer chip | 2 |
| Default model switch | `/api/model/set` | Settings > Providers | 3 |
| API keys | `/api/env` | Settings > Providers | 3 |
| Custom endpoint | `/api/providers/custom-endpoints` | Settings > Providers | 3 |
| Agents roster | `/api/profiles` | Agents tab | 4 |
| Agent run with tool cards | `/v1/runs` and events | Agents tab | 4 |
| Approvals, clarify questions | approval and clarify endpoints | Inline card | 4 |
| Steering a live run | `/v1/runs/{id}/steer` | Composer while running | 4 |
| Subagents | `subagent.*` events | Nested tool card | 4 |
| SOUL.md, agent model | `/api/profiles/{name}/*` | Agent settings | 4 |
| Skills | `/api/skills` | Capabilities > Skills | 5 |
| Toolsets | `/api/tools/toolsets` | Capabilities > Tools | 5 |
| MCP servers | `/api/mcp/servers` | Capabilities > MCP | 5 |
| Memory | `/api/memory`, `/api/learning/*` | Capabilities > Memory | 5 |
| Scheduled jobs | `/api/cron/jobs` | Capabilities > Routines | 5 |
| Messaging platforms | `/api/messaging/*`, `/api/pairing` | Capabilities > Channels | 5 |
| Logs, usage and cost | `/api/logs`, `/api/analytics/usage` | Settings > Server | 5 |
| Restart, update, backup | `/api/gateway/restart`, `/api/hermes/update`, `/api/ops/backup` | Settings > Server | 5 |
| Resume in-flight turn, rewind or edit message | WS `session.resume`, `prompt.submit` with truncate flags | Chat and Agents | 6 |
| Files and terminal on the server | `/api/fs/*`, PTY socket | Optional extra tab | 6+ |

## Risks and unverified items

| Item | Status | How to settle it |
|---|---|---|
| Everything here is from source and docs at main commit `8adc0f9`; Hermes was not run | Unverified in practice | Phase 0 curl spike |
| 9120 REST routes are the dashboard API, not a promised stable contract; the docs call the standalone dashboard deprecated | Risk | Pin Hermes version, contract tests, feature detection, keep the SSH fallback |
| Exact JSON shapes of many REST endpoints (route tables were read, not every payload) | Unverified | Capture fixtures; try `/openapi.json`; use the OpenRPC file for WS |
| Whether the Webapp listener works without building the bundle on a 4 GB machine | Unverified | Try it; use swap or build elsewhere |
| Whether multi-agent routing (`/p/chat/`) is on by default on a new install | Unverified | `hermes gateway migrate --dry-run`, or run `chat` on its own port as the API-server docs show |
| Which `platform_toolsets` key the WebSocket path reads for tools-off chat (`api_server` is verified, WS is not) | Unverified | That is why chat uses the API server first |
| Phenom II without AVX or SSE4: Hermes is Python, but some wheels, the headless browser or the local runtime may need those CPU flags | Unverified | `hermes doctor`, then try each optional feature |
| Session list field names and pagination details | Unverified | Fixtures |
| Anyone with the token runs commands as the server user | By design | Tailscale only, ufw, strong tokens, approvals, optional Docker backend |
| Hermes moves fast (a breaking auth change landed in July 2026, per the docs) | Risk | Update deliberately, read release notes, run contract tests after each update |

---

**Honest bottom line:** the architecture in this guide is well supported by the source. The unknowns are all small and cheap to test in Phase 0, and none of them should change the plan unless the Webapp listener turns out to be too heavy for the 4 GB laptop. In that case fall back to the API server plus SSH commands for management, or move the server role to a stronger machine.

## Sources

1. [API server guide](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/features/api-server.md) (hermes-agent docs)
2. [API server route table](https://github.com/NousResearch/hermes-agent/blob/main/gateway/platforms/api_server.py) (`gateway/platforms/api_server.py`)
3. [Runs routes](https://github.com/NousResearch/hermes-agent/blob/main/gateway/platforms/api_server_runs.py) (`gateway/platforms/api_server_runs.py`)
4. [Programmatic integration (ACP, gateway JSON-RPC, API server)](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/developer-guide/programmatic-integration.md) (hermes-agent docs)
5. [Gateway JSON-RPC contract (OpenRPC, 268 methods)](https://github.com/NousResearch/hermes-agent/blob/main/apps/shared/src/gateway-contract.openrpc.json) (`apps/shared`)
6. [Desktop app and remote backends](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/desktop.md) (hermes-agent docs)
7. [Connecting Desktop to many Hermes instances](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/multi-connection-desktop.md) (hermes-agent docs)
8. [Webapp authentication and session tokens](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/features/webapp-auth.md) (hermes-agent docs)
9. [Dashboard REST reference (deprecated page, same routes)](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/features/web-dashboard.md) (hermes-agent docs)
10. [Dashboard routers (config, env, models, skills, MCP, profiles)](https://github.com/NousResearch/hermes-agent/blob/main/hermes_cli/web_routers/config_env.py) (`hermes_cli/web_routers`)
11. [Configuring models and providers](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/configuring-models.md) (hermes-agent docs)
12. [Gateway over SSH: client contract](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/developer-guide/gateway-ssh-clients.md) (hermes-agent docs)
13. [Gateway internals (attach, ensure, service install)](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/developer-guide/gateway-internals.md) (hermes-agent docs)
14. [Agents (profiles)](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/profiles.md) (hermes-agent docs)
15. [Session storage](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/developer-guide/session-storage.md) (hermes-agent docs)
16. [Which file does what (SOUL, USER, MEMORY)](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/which-file-does-what.md) (hermes-agent docs)
17. [Toolset resolution (empty list means no tools)](https://github.com/NousResearch/hermes-agent/blob/main/tools/toolsets.py) (`tools/toolsets.py`)
18. [API key startup guard](https://github.com/NousResearch/hermes-agent/blob/main/hermes_cli/auth.py) (`hermes_cli/auth.py`)
19. [CLI reference (gateway, webapp, profile, config)](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/reference/cli-commands.md) (hermes-agent docs)
20. [Webapp configuration keys](https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/configuration.mdx) (hermes-agent docs)
