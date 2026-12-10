# Hermes desktop — redesign preview

A React + TypeScript + Tailwind v4 implementation of the Hermes desktop shell:
projects that hold chats, an agents tab, a connection screen and a full design
system preview.

The app started as a visual redesign and now has a working **live mode**: it can
talk to a real Hermes backend, list projects and sessions, stream answers over
the gateway WebSocket, and rename, fork or delete sessions.

- App: `/`
- Design system: `/styleguide`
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
(port `9119` in Hermes 0.23.x). The OpenAI-compatible API server on `8642` is
not enough: chat turns use the gateway WebSocket at `/api/ws`.

Start the backend on loopback, allowing the Vite origin:

```bash
HERMES_DESKTOP_DEV_SERVER=http://localhost:5173 \
  hermes serve --skip-build --port 9119
```

Then in the app open **Settings**:

1. Server address: `http://127.0.0.1:9119`.
2. Leave the access token empty on a loopback backend. `hermes serve` mints a
   per-process session token and injects it into its own page; the app reads it
   from there. It is never written to git.
3. Press **Test connection**. The app fetches the project tree and model options,
   and the chat tab switches from demo data to live sessions.
4. **Save** remembers the address (`localStorage`). Loopback tokens are re-read
   on each connect; remote tokens are stored in this browser for the preview.

For a remote backend, run `hermes serve` with a static
`HERMES_DASHBOARD_SESSION_TOKEN`, paste that token in Settings, and make sure the
server trusts the page origin (`HERMES_DESKTOP_DEV_SERVER`, or serve the built
app from the same origin). A packaged Tauri/Rust shell will bypass browser CORS;
that work is not in this repo yet.

`Settings → Disconnect` returns the app to the mock dataset.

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

## What is still mock or missing

- **Agents tab** starts with three demo agents (`Hermes`, `Ada`, `Scout`);
  created agents live only for the session. The profile UI now supports name,
  description and avatar editing, plus hide/show and delete, but the roster
  itself is not backed by Hermes profiles yet. The mascots, expressions and
  animated statuses are real UI.
  In live chat, statuses are driven by the Hermes gateway; the other agents keep
  sample activity so the states remain visible.
- **Approvals / clarify / steer** cards are not wired. A tool that needs
  approval can leave a turn waiting; the next chat workstream should listen for
  server→client requests on the socket.
- **Reconnect replay** (`session.events.since`) is not implemented. A dropped
  socket surfaces an error in the thread.
- **Slash commands and search within message history** are not implemented.
  The project list is read-only.
- **New chats** are created without a `cwd`, so Hermes files them under the
  no-project bucket. Scoping a new chat to the currently selected project is a
  small next step (`session.create` accepts `cwd`).
- The connection is browser-direct; without `HERMES_DESKTOP_DEV_SERVER` the
  backend's CORS and WebSocket origin gates reject the page.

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
4. Replace the browser-direct transport with a Tauri/Rust core and keep the
   gateway token in the OS keychain.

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
- The mock dataset is still used whenever no backend is connected.
- Hermes was tested here against `0.23.6`; the desktop gateway contract can move
  between versions.
