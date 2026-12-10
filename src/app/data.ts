import { DEFAULT_EYE_GEOMETRY } from '../mascot/engine/eye-geometry'
import type { ExpressionId, EyeStyle } from '../mascot/engine/bot-types'
import type { MascotShapeId } from '../mascot/figures'
import type { MascotLook } from '../mascot/mascot-types'
import type { AgentStatus } from './agentStatus'

export interface Chat {
  id: string
  title: string
  time: string
}

export interface Project {
  id: string
  name: string
  chats: Chat[]
}

export interface Agent {
  id: string
  name: string
  role: string
  /** Short line shown under the name in the agent sidebar. */
  tagline: string
  /** Longer intro shown in the agent chat hero. */
  greeting: string
  local?: boolean
  /** Starting activity for the preview. */
  initialStatus: AgentStatus
  /** Hidden bots are tucked under a collapsed section in the sidebar. */
  hidden?: boolean
  /** Optional uploaded photo; the mascot is used when absent. */
  avatar?: string
  /** What the demo agent shows while it works on a reply. */
  demoWork?: AgentStatus
  mascot: MascotLook
}

export interface ModelOption {
  id: string
  label: string
  note: string
}

export interface ModelGroup {
  provider: string
  providerId?: string
  models: ModelOption[]
}

export interface ChatModel {
  id: string
  label?: string
  provider?: string
}

export const ORCHESTRATOR_PROVIDER = 'moa'

export type ChatRunStage =
  | 'Preparing'
  | 'Uploading files'
  | 'Thinking'
  | 'Consulting models'
  | 'Combining responses'
  | 'Using tool'
  | 'Writing'
  | 'Stopping'

export interface ChatRun {
  startedAt: number
  stage: ChatRunStage
  tool?: string
  references?: { done: number; total: number }
}

export interface ChatRunResult {
  durationMs: number
  status: 'Completed' | 'Stopped' | 'Failed'
}

/** Mock of the `/api/model/options` shape: providers holding models. */
export const MODEL_GROUPS: ModelGroup[] = [
  {
    provider: 'Hermes',
    models: [
      {
        id: 'hermes-agent',
        label: 'Hermes agent',
        note: 'Server default · tools',
      },
    ],
  },
  {
    provider: 'Anthropic',
    models: [
      {
        id: 'anthropic/claude-sonnet-4',
        label: 'Claude Sonnet 4',
        note: '200k context · tools',
      },
      {
        id: 'anthropic/claude-haiku-3-5',
        label: 'Claude Haiku 3.5',
        note: '200k context · fast',
      },
    ],
  },
  {
    provider: 'Local',
    models: [
      {
        id: 'local/qwen3-8b',
        label: 'Qwen3 8B',
        note: '32k context · on device',
      },
      {
        id: 'local/llama3-2-3b',
        label: 'Llama 3.2 3B',
        note: '8k context · on device',
      },
    ],
  },
]

export type MessageBlock =
  | { kind: 'text'; text: string }
  | { kind: 'tool'; name: string; result: string; duration: string }
  | { kind: 'code'; language: string; code: string }

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  time?: string
  error?: boolean
  attachments?: string[]
  run?: ChatRunResult
  blocks: MessageBlock[]
}

export const PROJECTS: Project[] = [
  {
    id: 'desktop',
    name: 'Hermes desktop',
    chats: [
      { id: 'nav', title: 'Sidebar tree, revisited', time: '12:40' },
      { id: 'theme', title: 'Theme switch without a flash', time: 'Yesterday' },
      { id: 'composer', title: 'Composer grows with text', time: 'Mon' },
    ],
  },
  {
    id: 'site',
    name: 'Personal site',
    chats: [
      { id: 'copy', title: 'Portfolio copy pass', time: 'Yesterday' },
      { id: 'case', title: 'Case study layout', time: '3d' },
    ],
  },
  {
    id: 'research',
    name: 'Research notes',
    chats: [
      { id: 'models', title: 'Local models on the M-series', time: '4d' },
      { id: 'sse', title: 'SSE replay bug', time: '1w' },
    ],
  },
]

export const LOOSE_CHATS: Chat[] = [
  { id: 'weekly', title: 'Weekly review', time: 'Today' },
  { id: 'refs', title: 'Design references', time: 'Tue' },
]

function mascot(
  shape: MascotShapeId,
  color: string,
  eyes: EyeStyle,
  expression: ExpressionId,
  blush = false,
): MascotLook {
  return {
    shape,
    color,
    eyes,
    expression,
    blush,
    eyeGeometry: { ...DEFAULT_EYE_GEOMETRY },
  }
}

export const AGENTS: Agent[] = [
  {
    id: 'hermes',
    name: 'Hermes',
    role: 'Orchestrator',
    tagline: 'Routes your requests through the local core.',
    greeting:
      "I'm the agent this client talks to by default. Ask about the workspace and I'll route the request through the local core.",
    initialStatus: 'idle',
    mascot: mascot('cercle', '#2563eb', 'capsule', 'neutre'),
  },
  {
    id: 'ada',
    name: 'Ada',
    role: 'Code & diffs',
    tagline: 'Reads files and diffs, then writes the short version.',
    greeting:
      'I read files and diffs, then write the short version. Point me at a folder and I will start there.',
    initialStatus: 'reading',
    demoWork: 'reading',
    mascot: mascot('galet', '#2fbfa0', 'star', 'attentif'),
  },
  {
    id: 'scout',
    name: 'Scout',
    role: 'Web & sources',
    tagline: 'Searches the web and brings back sources.',
    greeting:
      'I search the web and the local archive, then bring back sources without the noise.',
    initialStatus: 'searching',
    demoWork: 'searching',
    mascot: mascot('goutte', '#f0b429', 'sparkle', 'curieux'),
  },
  {
    id: 'local',
    name: 'Local',
    role: 'On-device',
    tagline: 'Runs the local model on this machine.',
    greeting:
      'This agent runs on your machine with the local model. Nothing leaves the device.',
    local: true,
    initialStatus: 'thinking',
    demoWork: 'thinking',
    mascot: mascot('capsule', '#8b5cf6', 'round', 'concentre'),
  },
  {
    id: 'iris',
    name: 'Iris',
    role: 'Writing',
    tagline: 'Turns notes into prose and keeps the voice even.',
    greeting:
      'I turn notes into prose and keep the voice even. Give me an outline or a rough draft.',
    initialStatus: 'composing',
    demoWork: 'composing',
    mascot: mascot('fleur5', '#e152b0', 'flower6', 'reveur', true),
  },
  {
    id: 'nova',
    name: 'Nova',
    role: 'Research',
    tagline: 'Maps a question into threads, then chases the edges.',
    greeting:
      'I map a question into threads, then chase the edges. Ask me something broad.',
    initialStatus: 'idle',
    mascot: mascot('etoile5', '#e8483f', 'star4', 'excite'),
  },
]

/** Threads keyed by chat id. Chats without an entry start empty. */
export const THREADS: Record<string, ChatMessage[]> = {
  nav: [
    {
      id: 'nav-1',
      role: 'user',
      blocks: [
        {
          kind: 'text',
          text: 'Projects should hold chats now, not files. Can the tree keep its connectors?',
        },
      ],
    },
    {
      id: 'nav-2',
      role: 'assistant',
      time: '12:38',
      blocks: [
        {
          kind: 'text',
          text: "Yes. A project is a row with a chevron; its chats hang off the same guide line, one level deep. Loose chats sit under their own label, so the sidebar never implies a folder that isn't there.",
        },
        {
          kind: 'tool',
          name: 'projects.list',
          result: '3 projects · 9 chats',
          duration: '0.2s',
        },
      ],
    },
    {
      id: 'nav-3',
      role: 'user',
      blocks: [
        { kind: 'text', text: 'Keep counts on the project row, not on chats.' },
      ],
    },
    {
      id: 'nav-4',
      role: 'assistant',
      time: '12:40',
      blocks: [
        {
          kind: 'text',
          text: 'Done. Projects carry the count; chats carry time, set in tabular numerals so the right edge stays still.',
        },
      ],
    },
  ],
  theme: [
    {
      id: 'theme-1',
      role: 'user',
      blocks: [
        { kind: 'text', text: 'How do we open in dark without a white flash?' },
      ],
    },
    {
      id: 'theme-2',
      role: 'assistant',
      time: '09:12',
      blocks: [
        {
          kind: 'text',
          text: 'A tiny inline script resolves the stored preference before first paint, then React adopts the same value. Transitions run only on an explicit switch.',
        },
      ],
    },
    {
      id: 'theme-3',
      role: 'user',
      blocks: [
        { kind: 'text', text: 'And if the system preference changes while the app is open?' },
      ],
    },
    {
      id: 'theme-4',
      role: 'assistant',
      time: '09:14',
      blocks: [
        {
          kind: 'text',
          text: "The media query listener updates the System option live. An explicit Light or Dark choice ignores it until you switch back.",
        },
      ],
    },
  ],
  composer: [
    {
      id: 'composer-1',
      role: 'user',
      blocks: [{ kind: 'text', text: 'Should Enter send?' }],
    },
    {
      id: 'composer-2',
      role: 'assistant',
      time: '17:02',
      blocks: [
        {
          kind: 'text',
          text: 'Enter sends, Shift + Enter adds a line. The send circle stays grey until there is text, then flips to the inverse white.',
        },
      ],
    },
    {
      id: 'composer-3',
      role: 'user',
      blocks: [{ kind: 'text', text: 'And autosize?' }],
    },
    {
      id: 'composer-4',
      role: 'assistant',
      time: '17:03',
      blocks: [
        {
          kind: 'text',
          text: 'Grows to six lines, then scrolls. The container keeps its 20px radius through every step.',
        },
      ],
    },
  ],
  copy: [
    {
      id: 'copy-1',
      role: 'user',
      blocks: [{ kind: 'text', text: 'Tighten the hero line.' }],
    },
    {
      id: 'copy-2',
      role: 'assistant',
      time: '11:20',
      blocks: [
        {
          kind: 'text',
          text: 'One sentence survives: “Sessions that stay on your machine.” No adjective stacking, no second line.',
        },
      ],
    },
  ],
  case: [
    {
      id: 'case-1',
      role: 'user',
      blocks: [{ kind: 'text', text: 'Case study layout — cards or a table?' }],
    },
    {
      id: 'case-2',
      role: 'assistant',
      time: 'Yesterday',
      blocks: [
        {
          kind: 'text',
          text: 'A table. Three columns, 40px rows, no zebra striping. Cards only for the three featured projects above it.',
        },
      ],
    },
  ],
  models: [
    {
      id: 'models-1',
      role: 'user',
      blocks: [{ kind: 'text', text: 'Does the local model run offline?' }],
    },
    {
      id: 'models-2',
      role: 'assistant',
      time: '10:05',
      blocks: [
        {
          kind: 'text',
          text: 'Yes. The model and the transcript both stay on this machine; the gateway only proxies local sockets.',
        },
        {
          kind: 'code',
          language: 'toml',
          code: '# ~/.hermes/config.toml\n[model]\nname = "local/qwen3-8b"\ncontext = 32768',
        },
      ],
    },
    {
      id: 'models-3',
      role: 'user',
      blocks: [{ kind: 'text', text: 'Context floor for long sessions?' }],
    },
    {
      id: 'models-4',
      role: 'assistant',
      time: '10:07',
      blocks: [
        {
          kind: 'text',
          text: '32k. Below that the summarizer starts cutting history too early, and tool output gets lost first.',
        },
      ],
    },
  ],
  sse: [
    {
      id: 'sse-1',
      role: 'user',
      blocks: [{ kind: 'text', text: 'The stream stops after a reconnect.' }],
    },
    {
      id: 'sse-2',
      role: 'assistant',
      time: '14:22',
      blocks: [
        {
          kind: 'text',
          text: 'The client replays from the last seen id, but the server keeps offsets per connection. Send `Last-Event-ID` on reconnect and it lines up.',
        },
        {
          kind: 'tool',
          name: 'logs.tail',
          result: '42 lines · 2 warnings',
          duration: '1.4s',
        },
      ],
    },
    {
      id: 'sse-3',
      role: 'user',
      blocks: [{ kind: 'text', text: 'Does the fix land today?' }],
    },
    {
      id: 'sse-4',
      role: 'assistant',
      time: '14:25',
      blocks: [
        {
          kind: 'text',
          text: 'It is a three-line change in the proxy. I can open a draft once the replay tests pass.',
        },
      ],
    },
  ],
  weekly: [
    {
      id: 'weekly-1',
      role: 'user',
      blocks: [{ kind: 'text', text: 'Summarize this week.' }],
    },
    {
      id: 'weekly-2',
      role: 'assistant',
      time: '08:30',
      blocks: [
        {
          kind: 'text',
          text: 'Three projects, nine chats. The shell and the theme work are done; the composer still needs autosize. One bug stays open in the SSE proxy.',
        },
      ],
    },
  ],
  refs: [
    {
      id: 'refs-1',
      role: 'user',
      blocks: [{ kind: 'text', text: 'Keep a short list of references.' }],
    },
    {
      id: 'refs-2',
      role: 'assistant',
      time: 'Tue',
      blocks: [
        {
          kind: 'text',
          text: 'Three: a dense admin UI for spacing, a quiet rail for navigation, a palette for actions. None of them use color.',
        },
      ],
    },
  ],
}
