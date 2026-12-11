# Hermes desktop — redesign preview

A React + TypeScript + Tailwind v4 implementation of the Hermes desktop shell:
projects that hold chats, an agents tab, a connection screen and a full design
system preview.

The app started as a visual redesign and now has a working **live mode**: it can
talk to a real Hermes backend, list projects and sessions, stream answers over
the gateway WebSocket, and rename, fork or delete sessions.

- App: `/`
- Design system: `/styleguide`
- Agent statuses: `/statuses`
- Backend reference: [`HERMES_ARCHITECTURE.md`](./HERMES_ARCHITECTURE.md)
- Visual brief and rules: [`DESIGN_PROMPT.md`](./DESIGN_PROMPT.md)

## Run the frontend

```bash
npm install
npm run dev
```

Vite serves the app on `http://localhost:5173` (strict port).

```bash
npx tsc --noEmit
npm run build
npm run export:agents
```

`export:agents` writes one static SVG per agent into `public/agents/` from the
mascot engine. It is the only generated-asset step.

## Agent mascots

The Agents tab uses the open-source [Maskot](https://maskot.plinka.eu) engine
([ExtraBinoss/Maskot](https://github.com/ExtraBinoss/Maskot), MIT). Three default
agents have their own silhouette, color and expression, all with the white
capsule eyes:

`Hermes`, `Ada`, `Scout`.

![Agents tab: full-width search, large mascots, message previews](docs/agents.jpg)

- The sidebar shows 40 px mascots in 56 px rows. Each row has the name and a
  grey 13 px line: the last message preview, or the current status
  (`Searching the web`, `Reading files`, `Composing the answer`…) only while the
  agent is working.
- The plus button opens **Create new agent**: a name, 15 silhouettes and the
  Maskot color palette, with a live preview. Created agents are session-only in
  this preview.
- Chat header is a floating pill with the agent's mascot and name. The empty
  state shows a 72 px mascot, the name and one line of description.
- The pill gently widens on hover and opens the agent inspector on click. The
  inspector is a right-hand panel with inline editing for the name and
  description, plus Activity / Library tabs.
- Hovering the large avatar reveals **Edit avatar**; clicking it opens the
  compact studio (15 silhouettes, the Maskot palette, Generate / Upload /
  Reset). Every change applies immediately — there are no confirm buttons.
- Right-clicking an agent row opens **Edit agent / Hide agent / Delete agent**.
  There is no hover `⋯` button. Hidden agents collect in a collapsed
  **Hidden agents** section, where the same menu offers **Show agent**.
- Hermes chat status follows real gateway events and tool names. Under the last
  message, a status line shows what Hermes is doing: `Thinking`,
  `Searching the web`, `Reading files`… It follows `tool.start` / `tool.progress`
  (tool names are mapped with `statusForTool`), hides when the final answer
  starts streaming (`message.delta`), and text sent between tool calls
  (`message.interim`) becomes its own bubble.
- Working states animate the mascot with body motions (orbit, swirl, spinner,
  thinking dots). Idle mascots blink and every ~8–14 s shift to a random
  expression for a few seconds (the first one arrives after 3–6 s).
- The player samples on every animation frame (no artificial fps cap) and
  status/expression/shape changes morph in place instead of recreating the
  engine. Messages and the status line fade and slide in.
- Static exports live in `public/agents/*.svg` with a manifest. The engine source
  and notices are in `src/mascot/`.

![Create new agent dialog](docs/create-agent.jpg)

## Connect a real Hermes backend

This client speaks to the **desktop/Webapp backend** started by `hermes serve`
(port `9119` / `9120`). The OpenAI-compatible API server on `8642` is not
enough: chat turns use the gateway WebSocket at `/api/ws`. The packaged desktop
app probes `http://127.0.0.1:9119` and then `http://127.0.0.1:9120` on launch
and connects to the first live gateway it finds.

Hermes only answers cross-origin browser calls from origins it was started
with, so the app talks to it through a same-origin Vite dev proxy instead. The
proxy is configured from `.env.local` (gitignored):

```bash
cp .env.example .env.local
```

### Local Hermes on this Mac

```bash
hermes serve --skip-build --port 9119
```

`.env.local`:

```dotenv
HERMES_SERVER=http://127.0.0.1:9119
HERMES_TOKEN=
```

### Home server (`hermes-server`) over SSH

Keep the remote dashboard on loopback and tunnel it to the Mac:

```bash
npm run connect          # starts `hermes serve` on hermes-server + SSH tunnel
npm run dev
```

`.env.local`:

```dotenv
HERMES_SERVER=http://127.0.0.1:9120
HERMES_TOKEN=
```

`npm run connect` uses the `hermes-server` alias from `~/.ssh/config`. Override
it with `HERMES_SSH_HOST`, `HERMES_REMOTE_PORT` or `HERMES_LOCAL_PORT`.

Then open **Settings → Connection**. The dev-proxy card shows the configured
target; **Use proxy address** fills the address and **Test connection** verifies
REST + WebSocket. The loopback backend injects a per-process session token into
its own page, so the token can stay empty. It is read on every connect and is
never written to git.

For another machine, set `HERMES_SERVER` to its address (a Tailscale address
works) and paste its `HERMES_DASHBOARD_SESSION_TOKEN` into Settings. `npm run
dev` and `npm run preview` both serve the same `/hermes` proxy.

`Settings → Disconnect` returns the browser preview to the mock dataset and the
desktop app to its connection screen.

## What is real

- **Sessions and projects** — `GET /api/profiles/projects/tree` is mapped to the
  sidebar: non-empty projects become project rows, the special `__no_project__`
  bucket becomes loose chats. Titles, counts and times come from the server.
- **History** — `GET /api/sessions/{id}/messages`; assistant text and tool
  results are mapped into the transcript components.
- **Chat** — `session.create` / `session.resume` + `prompt.submit` over
  `/api/ws`; `message.delta`, `tool.complete` and `message.complete` drive the
  live reply. Chats shows the current phase and elapsed time with word and
  code-line animations during streaming. Stop calls `session.interrupt`.
- **Model picker** — searches the gateway catalog. A new chat passes
  `model` and `provider` to `session.create`. Existing chats use the
  session-scoped `config.set` switch and surface any gateway confirmation.
- **Orchestrator** — uses the connected gateway's enabled Mixture of Agents
  presets. Choose a preset next to the model picker. To return to a single
  model, pick one from the model list. The chat shows reviewer progress and
  synthesis when the gateway emits those events.
- **Composer** — images go through `image.attach_bytes`. Other files use
  `file.attach` and its returned reference. Attach by picker, drag and drop,
  or paste, up to 10 files and 10 MB per file. Dictation uses the connected
  gateway's `/api/audio/transcribe` endpoint or browser speech recognition in
  preview mode. Both put editable text in the draft.
- **Rename / fork / delete** — `session.title`, `session.branch_whole`,
  `session.close` + `session.delete`. Same inline rename and confirmation UI as
  in demo mode.
- **Agent presence** — the Agents header and sidebar render animated
  mascot avatars. The Hermes agent's status follows real socket events
  (`message.start`, `tool.start`, `message.delta`, `message.complete`,
  `gateway.closed`); the status strip shows the matching Maskot motion and the
  sidebar shows the label.
- **Connection** — real `GET /api/status` + authenticated session read, real
  model list for the active session.
- **Theme** — System / Light / Dark, persisted in `localStorage` under
  `hermes-theme`.
- **Typography** — the interface uses Anthropic Sans. In Chats the message
  field, user messages, and assistant replies share Anthropic Serif. The WOFF2
  assets are the web fonts served by [Anthropic's website](https://www.anthropic.com/).
  Golos Text and Noto Serif are sized to match them for Cyrillic.
- **Demo mode** — `/?demo=1` opens an empty chat in preview mode. Send a message
  to try streaming and Stop, with optional attachments or an Orchestrator
  preset. The saved gateway connection is kept for the regular app URL.
- **Design system** — all tokens and components from the brief, both themes.

## Memory architecture

The server runs the `scoped-memory` provider from
[`integrations/hermes-scoped-memory`](./integrations/hermes-scoped-memory) on top
of the built-in Hermes memory. Built-in `MEMORY.md` / `USER.md` stay active;
`session_search` remains the transcript archive.

| Scope | Key | Contents |
|---|---|---|
| `chat` | session / gateway chat | current task state, todos |
| `project` | git root or explicit `cwd` | decisions, conventions, facts, pitfalls |
| `agent` | Hermes profile | stable preferences and insights |

Storage on `hermes-server`:

```text
~/.hermes/scoped-memory/memory.db      SQLite + FTS5
~/.hermes/second-brain/
  agents/<profile>/INSIGHTS.md
  projects/<slug>/MEMORY.md
  chats/<chat>.md
```

Extraction is asynchronous, every 4 turns or on an explicit “remember” /
“запомни”, and at session end. It uses
`opencode-go/deepseek-v4.1-flash` with `reasoning_effort: low` by default.
Free models (`nemotron-3.5-lightning-free`, `mimo-v2.6-flash-free`,
`hy4-flash-free`, `big-pickle`) produce valid JSON but hit the provider’s
`Free usage limit reached` quickly, so they are opt-in through
`$HERMES_HOME/scoped-memory.json`.

Useful commands:

```bash
hermes memory status
sqlite3 ~/.hermes/scoped-memory/memory.db \
  "select scope, kind, content from entries order by updated_at desc limit 20;"
find ~/.hermes/second-brain -type f
```

The provider also exposes `scoped_memory_write`, `scoped_memory_search` and
`scoped_memory_forget` tools to the agent. Project scope activates for a
session with an explicit `cwd`: new chats started from a project row pass it,
while a loose **New chat** stays in Home.

## Two runtimes: server and Mac

Hermes keeps its brain and memory on `hermes-server`. A second Hermes
profile, `mac`, routes terminal and file tools to the Mac over SSH, so Mac
projects keep their real toolchain (Xcode, Homebrew, node, Docker, tests)
without copying the repository to the server.

| Profile | Terminal / file tools | Use for |
|---|---|---|
| `default` | local `hermes-server` | server projects, always-on work |
| `mac` | SSH to the Mac (`192.168.100.13`) | Mac projects and their real stack |

Both profiles use the same scoped-memory SQLite DB and second-brain vault;
project memory is shared, chat memory is keyed by session, agent insights use
the shared `default` key.

Setup:

1. On the Mac enable **System Settings → General → Sharing → Remote Login**
   (or `sudo systemsetup -setremotelogin on`).
2. The server key is at `~/.ssh/hermes_mac`; its public key is already in the
   Mac's `~/.ssh/authorized_keys`.
3. Test from the server:

   ```bash
   ssh -i ~/.ssh/hermes_mac alexandr@192.168.100.13 \
     'hostname; sw_vers -productVersion; uname -m'
   ```

4. In the app create a project with **Runs on → Mac** and a Mac path. Its
   chats are created in the `mac` profile with `cwd` set to that path, and the
   `Laptop` icon marks the runtime.

If the Mac sleeps or SSH is unavailable, tool calls fail; chats and memory
still work. GUI-only macOS apps are not reachable through this SSH session.

## What is still mock or missing

- **Agent chats vs chats** — sessions created by a first-party chat surface
  (`created_source: desktop` / `webapp`) go to **Chats**. Bot, peer and CLI
  conversations (for example the server's `Bot Chat` with `user_id: api-peer`)
  go to **Agents → Hermes** and are loaded and driven through the same gateway.
  The Agents tab still binds the default profile; `mac` sessions are merged
  into Chats.
- **Agents tab** shows the default Hermes profile in live mode and keeps the
  demo agent in preview mode. The profile UI supports name, description and
  avatar editing, plus hide/show and delete; created preview agents live only
  for the session.
- **Approvals / clarify / steer** cards are not wired. A tool that needs
  approval can leave a turn waiting; the next chat workstream should listen for
  server→client requests on the socket.
- **Reconnect replay** (`session.events.since`) is not implemented. A dropped
  socket surfaces an error in the thread.
- **Slash commands and search within message history** are not implemented.
  The project list is read-only apart from creating projects.
- **Loose new chats** are created without a `cwd`; project-scoped chats pass
  the project path.
- The browser preview talks to the gateway through the Vite dev/preview proxy.
  The packaged Tauri app uses the native HTTP and WebSocket plugins, so it can
  reach loopback, LAN, or Tailscale gateways without CORS.

## Code map

```text
src/
  App.tsx                  / vs /styleguide routing
  app/
    Workbench.tsx          shell state, live connection, chat send/mutations
    ChatsSidebar.tsx       projects, loose chats, search, row menu, rename
    AgentsSidebar.tsx      agent roster, animated avatars, status labels
    AgentAvatar.tsx        mascot avatar + status glyph
    agentStatus.ts         Hermes activity → Maskot motion/expression
    AgentCreateDialog.tsx  name, silhouette and color picker
    ChatView.tsx           transcript, live stream, composer, status strip
    SettingsView.tsx       connection, token, theme, disconnect
    AppRail.tsx            Chats / Agents / Settings / theme
    data.ts                demo projects, agent mascot looks, threads, models
  mascot/                  Maskot engine (MIT), player and SVG renderer
  lib/
    hermes.ts              REST + JSON-RPC client, session/tree types
    useTheme.ts            three-way theme preference
  ui/                      design-system components (buttons, fields, chat…)
  styles/
    tokens.css             CSS variables and .glass
    components.css         component styles
    app.css                app shell, settings, mascots, statuses
```

## Handoff notes

The chat tab is ready for someone to continue. The most useful next steps:

1. Wire approvals and clarify (`approval.respond` and `clarify.respond`).
2. Resume/replay after reconnect using `session.events.since`.
3. Scope new chats to a project (`session.create { cwd }`) and support moving a
   session between projects.
4. Keep the gateway token in the OS keychain instead of browser storage.

Agents are the parallel workstream: profiles via `/api/profiles`, SOUL and model
endpoints, then routing agent chats through the corresponding profile. The
mascot roster is already the visual layer; the next step is binding it to real
profiles and their event streams.

## Credits

- **Maskot** by ExtraBinoss — mascot engine, silhouettes, eyes, expressions,
  motion states. MIT. Source: https://github.com/ExtraBinoss/Maskot
- **Bloub** by Jérémy Perret and **Beam** — the original SVG mascot engine.
- **Thinking Orbs** by Jakub Antalik — orb geometry and presets.
- **Grok bot** by xAI — the original character idea and visual inspiration.
  Maskot and this client are independent, unaffiliated projects.

Full notices: `src/mascot/NOTICE.txt`, `src/mascot/LICENSE.md`, and the license
files under `src/mascot/engine/` and `src/mascot/thinking-orbs/`.

## Notes

- No credentials or tokens are committed. Runtime connection state lives in
  `localStorage` (`hermes-connection`).
- The mock dataset is used only by the browser preview. The packaged desktop
  app shows real gateway data only and starts on **Chats** once the backend
  answers.
- Hermes was tested here against `0.23.6`; the desktop gateway contract can move
  between versions.
