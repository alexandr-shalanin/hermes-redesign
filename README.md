# Hermes Desktop

**A calm, native-feeling desktop client for [Hermes Agent](https://github.com/NousResearch/hermes-agent).**
Projects, chats, agents, models and scoped memory — in one window on macOS, Windows and Linux.

[![Release](https://img.shields.io/github/v/release/alexandr-shalanin/hermes-redesign?include_prereleases&display_name=tag&style=flat-square)](https://github.com/alexandr-shalanin/hermes-redesign/releases)
[![Platforms](https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-5b5bd6?style=flat-square)](#download)
[![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://tauri.app)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111)](https://react.dev)

<img src="docs/chats.png" alt="Hermes Desktop — projects and chats" width="100%">

## Download

The current beta is **v0.2.0 Beta 2**. Grab the build for your platform from the
[releases page](https://github.com/alexandr-shalanin/hermes-redesign/releases).

| Platform | Package |
|---|---|
| macOS | Universal `.dmg` (Apple Silicon + Intel) |
| Windows | `.exe` installer (NSIS) |
| Linux | `.AppImage` and `.deb` |

The builds are unsigned. On macOS, open the app from
**System Settings → Privacy & Security → Open Anyway** the first time. On
Windows, SmartScreen may ask you to confirm the installer.

Hermes Desktop is a client: it needs a running Hermes backend. See
[Connect Hermes](#connect-hermes).

## What it does

Hermes Desktop connects the Agents tab to `hermes serve` over REST and
WebSocket. In the packaged desktop app, work chats and projects connect to a
separate OpenCode Server over its HTTP API.

- **Projects and chats** — projects group sessions; loose chats stay in
  **Recent**. Server projects get a managed folder under
  `~/User_Projects/<name>`; device projects use a folder you choose. Create
  projects and chats, rename, fork and delete sessions. Deleting a project
  removes its chats and scoped memory, and deletes the managed server folder.
- **Streaming answers** — token streaming, tool steps, elapsed time and a
  stop button. The transcript keeps user and assistant messages in a
  readable serif face.
- **Message actions and reactions** — right-click any message to reply,
  copy or react. Replies quote the original in the composer and in the
  sent bubble; the agent can react to your messages with a like, a heart
  or a fire.
- **Model picker and Orchestrator** — search the gateway model catalog and
  switch models per chat. Mixture-of-Agents presets from the gateway appear
  as Orchestrator options.
- **Attachments and dictation** — images and files up to 10 files / 10 MB
  each, by picker, drag-and-drop or paste. Dictation uses the gateway
  transcription endpoint when connected.
- **Agents** — the default Hermes profile with an animated mascot, live
  status (thinking, reading, searching, composing), an inspector and
  profile editing. Create additional agents with 15 silhouettes and the
  Maskot palette.
- **Workspace panel** — terminal, project files and live previews next to
  the chat.
- **Settings** — connection, models, agents, skills, toolsets, server,
  logs and appearance, all backed by the Hermes management API.
- **Theme** — System, Light and Dark. The dark theme uses a warm
  newsprint text palette.
- **Desktop details** — native HTTP/WebSocket transport, an overlay title
  bar on macOS, a draggable top strip, sidebar resizing and keyboard
  shortcuts.

## Connect OpenCode for work chats

Start `opencode serve` on the machine that holds the repositories. In
**Settings → Connection → OpenCode**, enter its server address and, if
configured, its server username and password. Use a protected HTTPS endpoint
for a remote server or forward its loopback port through SSH. Configure the
model provider in OpenCode on that machine.

Open a project with an absolute path on the OpenCode machine. OpenCode owns
the work sessions, reads and edits files, runs commands and sends requests
for approval. Existing Hermes chats remain stored on the Hermes Gateway.

## Server vault

The [Desktop vault plugin and setup guide](integrations/desktop-vault/README.md)
cover private in-chat login and one-time code forms for the Hermes browser.
Install the plugin on the server as well as updating Desktop.

## Connect Hermes

Hermes Desktop speaks to the **desktop / webapp backend** started by
`hermes serve` (usually port `9119`, or `9120` for the webapp listener).
The OpenAI-compatible API on `8642` is not enough: chat turns use the gateway
WebSocket at `/api/ws`.

### Local Hermes

```bash
hermes serve --skip-build --port 9119
```

Launch Hermes Desktop. On start it probes `http://127.0.0.1:9119` and then
`http://127.0.0.1:9120`, connects to the first live gateway and opens
**Chats** with your real sessions. The app reads the loopback session token
from the server page itself, so the token field can stay empty.

### Remote Hermes

Open **Settings → Connection**, enter the server address and the dashboard
session token, then press **Test connection**. A Tailscale or LAN address
works. If the gateway only listens on loopback, forward it first:

```bash
ssh -N -L 9120:127.0.0.1:9120 hermes-server
```

Then use `http://127.0.0.1:9120` in Settings.

`npm run connect` does the same for the development flow: it starts
`hermes serve` on the `hermes-server` SSH host and opens the tunnel. Override
the target with `HERMES_SSH_HOST`, `HERMES_REMOTE_PORT` or
`HERMES_LOCAL_PORT`.

**Settings → Disconnect** clears the session and returns the desktop app to
its connection screen.

## Screens

### Agents

Profiles are first-class. The Hermes agent has a live status that follows
gateway events (`message.start`, `tool.start`, `message.delta`,
`message.complete`), an inspector with Activity and Library tabs, and an
editable name, description and avatar.

<img src="docs/agents.png" alt="Hermes agent screen" width="100%">

### Create an agent

Pick a name, one of 15 silhouettes and a color from the Maskot palette. Next,
select a model from the live provider catalog and choose a work mode. The
connected desktop creates a dedicated Hermes profile before adding the agent
to the sidebar. Its mode can be changed in the agent inspector.

- **Fast** requests low reasoning for quick and routine tasks.
- **Auto** requests low reasoning for simple greetings and medium reasoning for tasks.
- **Deep** requests high reasoning for complex work.

<img src="docs/create-agent.png" alt="Create a new agent" width="100%">

### Settings

Connection, models, profiles, skills, toolsets, server health, logs and
appearance live in one place. The connection card shows the live gateway
version and session count.

<img src="docs/settings.png" alt="Hermes Desktop settings" width="100%">

## How it works

```text
┌───────────────────────────── Hermes Desktop (Tauri 2) ─────────────────────────────┐
│  React 19 + TypeScript + Tailwind v4                                               │
│                                                                                    │
│  Workbench ── ChatsView / ChatView ── SettingsView ── AgentInspector               │
│      │              │                    │                    │                    │
│      └──────────────┴────────── lib/hermes.ts ───────────────┘                    │
│                                     │                                              │
│            HTTP plugin (REST)       │        WebSocket plugin (gateway)            │
└─────────────────────────────────────┼──────────────────────────────────────────────┘
                                      │
                         hermes serve (9119 / 9120)
                         ├── REST: /api/status, /api/sessions, /api/config, …
                         └── JSON-RPC: /api/ws  (session.*, prompt.submit, tool.*)
```

- **Tauri shell** — the packaged app uses the native HTTP and WebSocket
  plugins, so it can reach loopback, LAN and Tailscale gateways without CORS.
  The browser dev preview uses the Vite `/hermes` proxy instead.
- **Sessions and projects** — `GET /api/profiles/projects/tree` maps to the
  sidebar: projects become project rows, `__no_project__` becomes loose chats.
  Titles, counts and timestamps come from the server.
- **History** — `GET /api/sessions/{id}/messages` is converted into the
  transcript components.
- **Chat** — `session.create` / `session.resume` + `prompt.submit` over
  `/api/ws`; `message.delta`, `tool.complete` and `message.complete` drive the
  reply. Stop calls `session.interrupt`.
- **Models** — the gateway catalog powers the model menu. A new chat passes
  `model` and `provider` to `session.create`; existing chats use the
  session-scoped `config.set` switch.
- **Orchestrator** — the gateway's enabled Mixture-of-Agents presets appear
  next to the model picker, including reviewer progress and synthesis events.
- **Attachments** — images go through `image.attach_bytes`; other files use
  `file.attach`. Dictation uses `/api/audio/transcribe` when connected.
- **Session actions** — `session.title`, `session.branch_whole`,
  `session.close` and `session.delete`, with the same inline rename and
  confirmation UI as the preview.
- **Desktop chrome** — macOS uses an overlay title bar with a hidden title,
  a theme-matched strip for the traffic lights and a custom drag region.

### Two runtimes

Hermes keeps its brain and memory on the server. A second profile, `mac`,
routes terminal and file tools to a Mac over SSH, so Mac projects keep their
real toolchain (Xcode, Homebrew, node, Docker, tests) without copying the
repository to the server.

| Profile | Terminal / file tools | Use for |
|---|---|---|
| `default` | local `hermes-server` | server projects, always-on work |
| `mac` | SSH to the Mac | Mac projects and their real stack |

Each profile can have its own scoped-memory database and second-brain vault.
To split an existing shared database, run
`python3 integrations/hermes-scoped-memory/isolate_profiles.py` on the
Hermes host for a dry run, then add `--apply`. The migration copies chat and
agent facts with identifiable owners, rebuilds their search indexes, and
preserves the original database and copies of the previous profile settings.
Previously shared project facts stay in the original database. An already
running session must reload its memory provider to pick up the new path.

## Scoped memory

The server runs the `scoped-memory` provider from
[`integrations/hermes-scoped-memory`](./integrations/hermes-scoped-memory) on
top of the built-in Hermes memory. Built-in `MEMORY.md` / `USER.md` stay
active; `session_search` remains the transcript archive.

| Scope | Key | Contents |
|---|---|---|
| `chat` | session / gateway chat | current task state, todos |
| `project` | git root or explicit `cwd` within the configured profile store | decisions, conventions, facts, pitfalls |
| `agent` | Hermes profile | stable preferences and insights |

Storage on the server:

```text
~/.hermes/scoped-memory/memory.db      SQLite + FTS5
~/.hermes/second-brain/
  agents/<profile>/INSIGHTS.md
  projects/<slug>/MEMORY.md
  chats/<chat>.md
```

Extraction is asynchronous, every 5 turns or on an explicit “remember” /
“запомни”, and at session end. It uses
`opencode-go/deepseek-v4.1-flash` with `reasoning_effort: low` by default.
Free models are opt-in through `$HERMES_HOME/scoped-memory.json`.

In **Settings → Agents**, **Очистить контекст** starts a fresh working
session for an idle agent. This Mac still displays the earlier messages in
the same conversation. Automatic Hermes compaction runs independently.

On a server configured with scoped memory, the desktop can provision new
agents from the dedicated `desktop-agent-template` profile. The template's
description must be `Desktop agent template (private memory)` after its empty
memory and profile-relative memory paths have been prepared. The server
administrator can use `integrations/hermes-scoped-memory/tune_desktop_agents.py`
in dry-run mode or with `--apply` to tune messenger profiles and prepare the
unused template. Existing agent configuration and SOUL changes are backed up.

Deletion is part of the contract:

- deleting a chat removes its `chat` rows, counters and Markdown mirror;
- deleting a project removes `project` memory for its workspace path and the
  managed `~/User_Projects/<name>` folder (device folders stay on the device);
- deleting a non-default Hermes profile removes its `agent` memory; the `mac`
  profile shares the `default` agent scope, so deleting `mac` leaves that scope
  intact.

The management half is in
[`integrations/hermes-scoped-memory-admin`](./integrations/hermes-scoped-memory-admin).
It also exposes a CLI for maintenance:

```bash
hermes scoped-memory delete-chat <session-id>
hermes scoped-memory delete-project <workspace-path>
hermes scoped-memory delete-agent <profile>
hermes scoped-memory cleanup --all
```

Useful commands:

```bash
hermes memory status
sqlite3 ~/.hermes/scoped-memory/memory.db \
  "select scope, kind, content from entries order by updated_at desc limit 20;"
find ~/.hermes/second-brain -type f
```

The provider also exposes `scoped_memory_write`, `scoped_memory_search` and
`scoped_memory_forget` to the agent. Project scope activates for a session with
an explicit `cwd`: chats started from a project row pass it, while a loose
**New chat** stays in Home.

## Development

Requirements: Node 22+, Rust stable and the Tauri 2 system dependencies for
your platform.

```bash
npm install
cp .env.example .env.local     # point it at your Hermes backend
npm run dev                    # browser preview on http://localhost:5173
```

`.env.local`:

```dotenv
HERMES_SERVER=http://127.0.0.1:9119
HERMES_TOKEN=
```

The Vite dev proxy forwards `/hermes` to `HERMES_SERVER` and rewrites the
`Origin` header, so the gateway answers as if the request came from its own
page. `npm run preview` serves the same proxy.

Desktop development and packaging:

```bash
npm run desktop:dev            # Tauri window with Vite HMR
npm run desktop:build          # .app + .dmg (or platform equivalent)
```

Checks:

```bash
npx tsc --noEmit
npm run build
```

The browser app also exposes two design routes:

- `/styleguide` — tokens and component states
- `/statuses` — mascot status preview

### Project layout

```text
src/
  App.tsx                  /, /styleguide and /statuses routing
  app/
    Workbench.tsx          shell state, connection, chat send/mutations
    ChatsSidebar.tsx       projects, loose chats, search, row menu, rename
    ChatsView.tsx          transcript, streaming, composer, topic rail
    ChatView.tsx           agent chat and status strip
    AgentInspector.tsx     profile editor, activity and library
    SettingsView.tsx       connection, theme, management sections
    settings/              models, agents, tools, server, advanced
    data.ts                demo dataset and agent looks
  lib/
    hermes.ts              REST + JSON-RPC client, session/tree types
    hermesSettings.ts      management REST surface
    transport.ts           browser fetch / Tauri HTTP indirection
    desktopWebSocket.ts    WebSocket shim over the Tauri plugin
  mascot/                  Maskot engine (MIT), avatars and SVG renderer
  ui/                      design-system components
  styles/                  tokens, components, app shell, chats
src-tauri/                 Tauri 2 shell, capabilities, icons
integrations/              Hermes server plugins
scripts/                   connect and asset export helpers
```

## What is still missing

- **Approvals** are wired: commands, folder and site requests show an inline
  card and answer the gateway's `approval` server request. **Steering** a live
  turn works from the composer (`session.steer`): text can be sent while the
  agent works without stopping it. **Clarify and sudo** cards are not wired
  yet; their server requests are declined quickly so a tool fails instead of
  waiting.
- **Reconnect replay** (`session.events.since`) is not implemented. A dropped
  socket surfaces an error in the thread.
- **Slash commands and message-history search** are not implemented. The
  project list is read-only apart from creating projects.
- **Tokens** are kept in browser storage, not the OS keychain.
- **Builds are unsigned**. macOS and Windows will show their usual warnings.
- **Demo data** is browser-preview only. The packaged desktop app shows real
  gateway data and nothing else.

## Credits

- **Maskot** by ExtraBinoss — mascot engine, silhouettes, eyes, expressions and
  motion states. MIT. <https://github.com/ExtraBinoss/Maskot>
- **Bloub** by Jérémy Perret and **Beam** — the original SVG mascot engine.
- **Thinking Orbs** by Jakub Antalik — orb geometry and presets.
- **Grok bot** by xAI — the original character idea and visual inspiration.

Full notices: `src/mascot/NOTICE.txt`, `src/mascot/LICENSE.md`, and the license
files under `src/mascot/engine/` and `src/mascot/thinking-orbs/`.

The interface uses Anthropic Sans and Anthropic Serif, with Golos Text and Noto
Serif as Cyrillic companions.

## Notes

- No credentials or tokens are committed. Runtime connection state lives in
  `localStorage` (`hermes-connection`).
- Hermes was tested against `0.23.6`; the desktop gateway contract can move
  between versions.
- The app code is © 2026 Alexandr Shalanin. Third-party components keep their
  own licenses.
