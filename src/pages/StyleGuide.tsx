import { useEffect, useState } from 'react'
import {
  ArrowUp,
  Bot,
  Brain,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Cpu,
  File,
  FileText,
  Folder,
  Inbox,
  KeyRound,
  LoaderCircle,
  MessageSquare,
  MoreHorizontal,
  PanelLeft,
  Paperclip,
  Pencil,
  Plug,
  Plus,
  Search,
  Settings,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from 'lucide-react'

import { Section, Specimen } from '../ui/Section'
import { Button } from '../ui/Button'
import { IconButton } from '../ui/IconButton'
import { CountBadge, Badge, MonoTag, StatusDot } from '../ui/Badge'
import { Segmented } from '../ui/Segmented'
import { Switch, Checkbox, Radio } from '../ui/Controls'
import {
  TextField,
  SearchField,
  TextArea,
  SelectField,
  FieldHint,
  FieldError,
  Kbd,
} from '../ui/Inputs'
import { Card } from '../ui/Card'
import { AGENTS } from '../app/data'
import { Table } from '../ui/Table'
import { Avatar } from '../ui/Avatar'
import { Composer } from '../ui/Composer'
import {
  AssistantMessage,
  UserMessage,
  ToolRow,
  Streaming,
  InlineCode,
  CodeBlock,
} from '../ui/Chat'
import { Rail, Sidebar, CombinationDemo } from '../ui/Nav'
import {
  OverlayTile,
  DropdownMenu,
  ContextMenu,
  TooltipBubble,
  PopoverCard,
  CommandPalette,
  ModalCard,
  ToastBar,
} from '../ui/Overlays'
import { BrandMark } from '../ui/BrandMark'
import type { IconComponent } from '../ui/types'
import { useTheme } from '../lib/useTheme'

/* ------------------------------ data ------------------------------- */

const THEME_OPTIONS = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const

const TOKEN_GROUPS = [
  {
    label: 'Surfaces',
    tokens: [
      '--bg',
      '--bg-elevated',
      '--surface-1',
      '--surface-2',
      '--surface-3',
    ],
  },
  {
    label: 'Lines',
    tokens: ['--border', '--border-strong', '--border-emphasis'],
  },
  {
    label: 'Text',
    tokens: ['--text-1', '--text-2', '--text-3', '--text-4'],
  },
  {
    label: 'Inverse & focus',
    tokens: ['--inverse-bg', '--inverse-text', '--focus-ring'],
  },
  {
    label: 'Semantic',
    tokens: ['--danger', '--warning', '--success'],
  },
]

const ALL_TOKENS = TOKEN_GROUPS.flatMap((group) => group.tokens)

const LINE_TOKENS = new Set([
  '--border',
  '--border-strong',
  '--border-emphasis',
  '--focus-ring',
])

const TYPE_ROLES = [
  {
    name: 'Display',
    meta: '32 / 38 · 600',
    className: 't-display',
    sample: 'Sessions, at a glance.',
  },
  {
    name: 'H1',
    meta: '24 / 30 · 600',
    className: 't-h1',
    sample: 'Recent conversations',
  },
  {
    name: 'H2',
    meta: '19 / 26 · 600',
    className: 't-h2',
    sample: 'Model & reasoning',
  },
  {
    name: 'H3',
    meta: '15 / 20 · 600',
    className: 't-h3',
    sample: 'Default agent',
  },
  {
    name: 'Body',
    meta: '14 / 21 · 400',
    className: 't-body',
    sample:
      'The gateway owns every session, so every device sees the same history.',
  },
  {
    name: 'Body secondary',
    meta: '14 / 21 · 400',
    className: 't-body-2',
    sample:
      'Secondary paragraphs sit a step back — labels, hints and descriptions.',
  },
  {
    name: 'Label / UI',
    meta: '13 / 18 · 500',
    className: 't-label',
    sample: 'Attach file',
  },
  {
    name: 'Caption / meta',
    meta: '12 / 16 · 400',
    className: 't-caption',
    sample: 'Updated 4 minutes ago',
  },
  {
    name: 'Mono code',
    meta: '13 / 20 · 400',
    className: 't-mono',
    sample: 'session.create → run.completed',
  },
]

const SPACING = [2, 4, 8, 12, 16, 20, 24, 32, 40, 56, 72]

const RADII = [
  { token: 'r-xs', value: '6', css: 'var(--r-xs)' },
  { token: 'r-sm', value: '8', css: 'var(--r-sm)' },
  { token: 'r-md', value: '12', css: 'var(--r-md)' },
  { token: 'r-lg', value: '16', css: 'var(--r-lg)' },
  { token: 'r-xl', value: '20', css: 'var(--r-xl)' },
  { token: 'r-full', value: 'full', css: 'var(--r-full)' },
]

const ICONS: { name: string; Icon: IconComponent }[] = [
  { name: 'message-square', Icon: MessageSquare },
  { name: 'bot', Icon: Bot },
  { name: 'settings', Icon: Settings },
  { name: 'plus', Icon: Plus },
  { name: 'search', Icon: Search },
  { name: 'folder', Icon: Folder },
  { name: 'file', Icon: File },
  { name: 'key-round', Icon: KeyRound },
  { name: 'cpu', Icon: Cpu },
  { name: 'plug', Icon: Plug },
  { name: 'brain', Icon: Brain },
  { name: 'clock', Icon: Clock },
  { name: 'terminal', Icon: Terminal },
  { name: 'sparkles', Icon: Sparkles },
  { name: 'chevron-down', Icon: ChevronDown },
  { name: 'panel-left', Icon: PanelLeft },
  { name: 'more-horizontal', Icon: MoreHorizontal },
  { name: 'copy', Icon: Copy },
  { name: 'check', Icon: Check },
  { name: 'x', Icon: X },
  { name: 'trash-2', Icon: Trash2 },
  { name: 'pencil', Icon: Pencil },
  { name: 'arrow-up', Icon: ArrowUp },
  { name: 'paperclip', Icon: Paperclip },
]

const FILES = [
  {
    name: 'team-spirit-breaker.pdf',
    user: 'Mega Jamal',
    initials: 'M',
    updated: '2h ago',
    size: '2.4 MB',
  },
  {
    name: 'concept-design.fig',
    user: 'Lev Komtsev',
    initials: 'L',
    updated: 'Yesterday',
    size: '18.1 MB',
  },
  {
    name: 'session-notes.md',
    user: 'Anna Reed',
    initials: 'A',
    updated: '3d ago',
    size: '12 KB',
  },
]

const NOTES = [
  "The reference's folder illustrations are replaced by Lucide icon tiles. Illustrations and emojis stay out, per the brief.",
  'Two tokens were added beyond the list: --border-emphasis for hover/focus borders, and --focus-halo as a softer alternative for inputs. Both are themed.',
  'JetBrains Mono is bundled locally through @fontsource (400/500). SF Pro Rounded resolves from ui-rounded, so the UI face ships nothing.',
  'Light theme reuses the same semantic colors. Only surfaces, lines and text flip; status colors stay small and muted.',
  'The theme switch is three-way. Dark is the default on first run, and "System" is resolved before first paint so there is no flash.',
  'The segmented thumb is positioned with percentages, so no measurement is needed and it works at any width.',
  'Hover, pressed and focus states cannot be captured statically, so their specimens use forced demo classes for review only.',
  'The page is plain Vite + React today. It is ready to be mounted at /styleguide inside the Tauri shell in Phase 1.',
  'Copy buttons confirm with a check icon instead of a toast, to keep the page quiet.',
  "The rail's edge indicator uses --text-1, so it stays visible in both themes: white on dark, ink on light.",
]

/* --------------------------- token reader -------------------------- */

function useTokenValues(tokens: readonly string[], theme: string) {
  const [values, setValues] = useState<Record<string, string>>({})

  useEffect(() => {
    const styles = getComputedStyle(document.documentElement)
    const next: Record<string, string> = {}
    for (const token of tokens) {
      next[token] = styles.getPropertyValue(token).trim()
    }
    setValues(next)
  }, [tokens, theme])

  return values
}

/* ------------------------------ page ------------------------------- */

export default function StyleGuide() {
  const { pref, resolved, setPref } = useTheme()
  const values = useTokenValues(ALL_TOKENS, resolved)

  const [group, setGroup] = useState<'folders' | 'tags'>('folders')
  const [filter, setFilter] = useState<'all' | 'chats' | 'agents'>('all')
  const [tools, setTools] = useState(true)
  const [streaming, setStreaming] = useState(false)
  const [remember, setRemember] = useState(true)
  const [tokenCounts, setTokenCounts] = useState(false)
  const [approval, setApproval] = useState<'manual' | 'auto' | 'deny'>('manual')

  useEffect(() => {
    document.title = 'Hermes — Design system'
    return () => {
      document.title = 'Hermes'
    }
  }, [])

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      <header className="page-top">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-6 py-3 md:px-8">
          <div className="flex items-center gap-3">
            <span style={{ color: 'var(--text-1)' }}>
              <BrandMark />
            </span>
            <div>
              <div className="t-h3">Hermes</div>
              <div className="t-caption">Design system · Style preview</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <a className="btn btn-ghost btn-sm" href="/">
              Open app
            </a>
            <MonoTag>v0.1</MonoTag>
            <Segmented
              label="Theme"
              options={THEME_OPTIONS}
              value={pref}
              onChange={setPref}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1120px] px-6 pb-40 pt-10 md:px-8">
        <div style={{ paddingTop: 4 }}>
          <p className="t-eyebrow">Style preview</p>
          <h1 className="t-display" style={{ marginTop: 10, marginBottom: 10 }}>
            One quiet visual language.
          </h1>
          <p className="t-body-2" style={{ maxWidth: 560 }}>
            Every token and component from the brief, side by side. Switch the
            theme in the header, then hover, focus and type to feel the states.
          </p>
        </div>

        {/* 01 — Colors */}
        <Section
          id="colors"
          index="01 · Foundations"
          title="Color tokens"
          description="Dark is the primary theme; light mirrors it. Every value below is read live from the active theme, never hard-coded in a component."
        >
          <div className="flex flex-col gap-6">
            {TOKEN_GROUPS.map((groupTokens) => (
              <Specimen key={groupTokens.label} label={groupTokens.label}>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {groupTokens.tokens.map((token) => (
                    <div className="swatch" key={token}>
                      <div
                        className="swatch-chip"
                        style={
                          LINE_TOKENS.has(token)
                            ? undefined
                            : { background: `var(${token})` }
                        }
                      >
                        {LINE_TOKENS.has(token) ? (
                          <span
                            className="swatch-lines"
                            style={{ color: `var(${token})` }}
                          >
                            <i />
                            <i />
                            <i />
                          </span>
                        ) : null}
                      </div>
                      <div className="swatch-name" title={token}>
                        {token.replace('--', '')}
                      </div>
                      <div
                        className="swatch-value tnum"
                        title={values[token]}
                      >
                        {values[token] ?? '\u00a0'}
                      </div>
                    </div>
                  ))}
                </div>
              </Specimen>
            ))}
          </div>
        </Section>

        {/* 02 — Typography */}
        <Section
          id="type"
          index="02 · Foundations"
          title="Type scale"
          description="SF Pro Rounded for the interface, JetBrains Mono for code, IDs, paths and counts."
        >
          <div>
            {TYPE_ROLES.map((role) => (
              <div className="type-row" key={role.name}>
                <div className="type-meta">
                  <span className="t-label" style={{ color: 'var(--text-1)' }}>
                    {role.name}
                  </span>
                  <span className="t-caption tnum">{role.meta}</span>
                </div>
                <span className={role.className}>{role.sample}</span>
              </div>
            ))}
          </div>
        </Section>

        {/* 03 — Spacing & radius */}
        <Section
          id="spacing"
          index="03 · Foundations"
          title="Spacing & radius"
          description="A 4px grid for space, six radii for geometry. Nothing in between."
        >
          <div className="flex flex-col gap-8">
            <Specimen label="Spacing scale (px)">
              <div className="flex flex-wrap items-center gap-x-7 gap-y-4">
                {SPACING.map((value) => (
                  <div key={value} className="flex items-center gap-3">
                    <span
                      className="t-caption tnum"
                      style={{ width: 20, textAlign: 'right' }}
                    >
                      {value}
                    </span>
                    <span className="space-bar" style={{ width: value }} />
                  </div>
                ))}
              </div>
            </Specimen>
            <Specimen label="Radius scale">
              <div className="flex flex-wrap gap-6">
                {RADII.map((radius) => (
                  <div
                    key={radius.token}
                    className="flex flex-col items-center gap-2"
                  >
                    <span
                      className="radius-box"
                      style={{ borderRadius: radius.css }}
                    />
                    <span className="t-caption tnum">
                      {radius.token} · {radius.value}
                    </span>
                  </div>
                ))}
              </div>
            </Specimen>
          </div>
        </Section>

        {/* 04 — Icons */}
        <Section
          id="icons"
          index="04 · Foundations"
          title="Icons"
          description="Lucide only, stroke 1.5. Default color --text-2; hover and active lift to --text-1."
        >
          <div className="grid grid-cols-4 gap-1 sm:grid-cols-6 lg:grid-cols-8">
            {ICONS.map(({ name, Icon }) => (
              <div className="icon-cell" key={name}>
                <Icon size={20} strokeWidth={1.5} />
                <span>{name}</span>
              </div>
            ))}
          </div>
          <div className="demo-row" style={{ marginTop: 20 }}>
            <span className="t-caption">Sizes</span>
            <span className="flex items-center gap-2" title="16px">
              <Bot size={16} strokeWidth={1.5} />
              <span className="t-caption tnum">16</span>
            </span>
            <span className="flex items-center gap-2" title="18px">
              <Bot size={18} strokeWidth={1.5} />
              <span className="t-caption tnum">18</span>
            </span>
            <span className="flex items-center gap-2" title="20px">
              <Bot size={20} strokeWidth={1.5} />
              <span className="t-caption tnum">20</span>
            </span>
          </div>
        </Section>

        {/* 05 — Buttons */}
        <Section
          id="buttons"
          index="05 · Components"
          title="Buttons"
          description="One primary per view. Everything else is a grey surface, a ghost or a small danger action."
        >
          <div className="flex flex-col gap-7">
            <Specimen label="Variants">
              <div className="demo-row">
                <Button variant="primary" icon={Plus}>
                  New session
                </Button>
                <Button variant="secondary">Duplicate</Button>
                <Button variant="ghost">Cancel</Button>
                <Button variant="danger" icon={Trash2}>
                  Delete
                </Button>
                <Button variant="primary" icon={Plus} disabled>
                  New session
                </Button>
              </div>
            </Specimen>
            <Specimen label="Sizes & icon buttons">
              <div className="demo-row">
                <Button variant="secondary">Default</Button>
                <Button variant="secondary" size="sm">
                  Small
                </Button>
                <IconButton label="Search">
                  <Search size={18} strokeWidth={1.5} />
                </IconButton>
                <IconButton label="More actions">
                  <MoreHorizontal size={18} strokeWidth={1.5} />
                </IconButton>
                <IconButton label="Copied" small active>
                  <Check size={16} strokeWidth={1.5} />
                </IconButton>
              </div>
            </Specimen>
            <Specimen label="States (secondary)">
              <div className="demo-row">
                <Button variant="secondary">Default</Button>
                <Button variant="secondary" className="demo-hover">
                  Hover
                </Button>
                <Button variant="secondary" className="demo-pressed">
                  Pressed
                </Button>
                <Button variant="secondary" className="demo-focus">
                  Focus
                </Button>
                <Button variant="secondary" disabled>
                  Disabled
                </Button>
              </div>
            </Specimen>
          </div>
        </Section>

        {/* 06 — Inputs */}
        <Section
          id="inputs"
          index="06 · Components"
          title="Inputs"
          description="44px tall, 12 radius, a hairline that strengthens on hover and focus. Keys are write-only in the real app."
        >
          <div className="grid gap-6 md:grid-cols-2">
            <Specimen label="Text">
              <TextField placeholder="Session title" />
            </Specimen>
            <Specimen label="Search">
              <SearchField placeholder="Search sessions" />
            </Specimen>
            <Specimen label="Select">
              <SelectField defaultValue="hermes-agent">
                <option value="hermes-agent">hermes-agent</option>
                <option value="chat">chat</option>
                <option value="research">research</option>
              </SelectField>
            </Specimen>
            <Specimen label="Error">
              <TextField
                className="is-error"
                defaultValue="short"
                aria-invalid="true"
              />
              <FieldError>Key must be at least 16 characters.</FieldError>
            </Specimen>
            <Specimen label="Textarea">
              <TextArea placeholder="System prompt…" defaultValue="" />
              <FieldHint>Saved per agent, applied at the next session.</FieldHint>
            </Specimen>
            <Specimen label="Shortcut chip & disabled">
              <div className="demo-row" style={{ marginBottom: 12 }}>
                <Kbd>⌘ K</Kbd>
                <Kbd>Esc</Kbd>
                <span className="t-caption">Opens the command palette</span>
              </div>
              <TextField placeholder="Locked field" disabled />
            </Specimen>
          </div>
        </Section>

        {/* 07 — Segmented */}
        <Section
          id="segmented"
          index="07 · Components"
          title="Segmented control"
          description="Equal segments on a surface-1 track. The thumb is surface-3 and moves in 180ms."
        >
          <div className="flex flex-wrap items-start gap-9">
            <Specimen label="Two options">
              <Segmented
                label="Group by"
                options={[
                  { value: 'folders', label: 'Folders' },
                  { value: 'tags', label: 'Tags' },
                ]}
                value={group}
                onChange={setGroup}
              />
            </Specimen>
            <Specimen label="Three options">
              <Segmented
                label="Filter sessions"
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'chats', label: 'Chats' },
                  { value: 'agents', label: 'Agents' },
                ]}
                value={filter}
                onChange={setFilter}
              />
            </Specimen>
            <Specimen label="Full width">
              <div style={{ width: 260 }}>
                <Segmented
                  full
                  label="Group by, full width"
                  options={[
                    { value: 'folders', label: 'Folders' },
                    { value: 'tags', label: 'Tags' },
                  ]}
                  value={group}
                  onChange={setGroup}
                />
              </div>
            </Specimen>
          </div>
        </Section>

        {/* 08 — Controls */}
        <Section
          id="controls"
          index="08 · Components"
          title="Toggle, checkbox, radio"
          description="Monochrome. “On” is a white inverse fill, never an accent color."
        >
          <div className="grid gap-6 md:grid-cols-3">
            <Specimen label="Switch">
              <div className="flex flex-col gap-1">
                <Switch
                  label="Tools enabled"
                  checked={tools}
                  onChange={setTools}
                />
                <Switch
                  label="Stream responses"
                  checked={streaming}
                  onChange={setStreaming}
                />
                <Switch
                  label="Disabled"
                  checked
                  onChange={() => undefined}
                  disabled
                />
              </div>
            </Specimen>
            <Specimen label="Checkbox">
              <div className="flex flex-col gap-1">
                <Checkbox
                  label="Remember this machine"
                  checked={remember}
                  onChange={setRemember}
                />
                <Checkbox
                  label="Show token counts"
                  checked={tokenCounts}
                  onChange={setTokenCounts}
                />
                <Checkbox
                  label="Disabled"
                  checked
                  onChange={() => undefined}
                  disabled
                />
              </div>
            </Specimen>
            <Specimen label="Radio">
              <div
                className="flex flex-col gap-1"
                role="radiogroup"
                aria-label="Approval mode"
              >
                <Radio
                  label="Manual approval"
                  name="approval"
                  checked={approval === 'manual'}
                  onChange={() => setApproval('manual')}
                />
                <Radio
                  label="Auto approve"
                  name="approval"
                  checked={approval === 'auto'}
                  onChange={() => setApproval('auto')}
                />
                <Radio
                  label="Deny all"
                  name="approval"
                  checked={approval === 'deny'}
                  onChange={() => setApproval('deny')}
                />
              </div>
            </Specimen>
          </div>
        </Section>

        {/* 09 — Badges */}
        <Section
          id="badges"
          index="09 · Components"
          title="Badges & status"
          description="Counts use tabular numbers. Status color is a 6px dot, never a colored surface."
        >
          <div className="grid gap-6 md:grid-cols-3">
            <Specimen label="Counts">
              <div className="demo-row">
                <CountBadge>12</CountBadge>
                <CountBadge>8</CountBadge>
                <CountBadge>4</CountBadge>
              </div>
            </Specimen>
            <Specimen label="Status">
              <div className="flex flex-col gap-2">
                <StatusDot tone="success">Online</StatusDot>
                <StatusDot tone="warning">Degraded</StatusDot>
                <StatusDot tone="danger">Offline</StatusDot>
                <StatusDot tone="idle">Idle</StatusDot>
              </div>
            </Specimen>
            <Specimen label="Tags">
              <div className="demo-row">
                <MonoTag>hermes-agent</MonoTag>
                <MonoTag>opencode-go</MonoTag>
                <MonoTag>session_9f2c</MonoTag>
                <Badge>beta</Badge>
              </div>
            </Specimen>
          </div>
        </Section>

        {/* 10 — Navigation */}
        <Section
          id="navigation"
          index="10 · Components"
          title="Navigation"
          description="A 64px rail, a 280px sidebar and a content pane. Selected rows rise by background step; the rail uses a white edge indicator."
        >
          <div
            className="flex overflow-hidden"
            style={{
              height: 520,
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-xl)',
            }}
          >
            <Rail showMark />
            <Sidebar />
            <div className="min-w-0 flex-1 p-6">
              <div className="t-eyebrow">Content</div>
              <h3 className="t-h1" style={{ marginTop: 8 }}>
                Surfaces stack in steps.
              </h3>
              <p
                className="t-body-2"
                style={{ marginTop: 6, maxWidth: 360 }}
              >
                Rail and sidebar sit on --bg-elevated. The main area is --bg.
                Selected rows rise to --surface-3. No shadows are involved.
              </p>
              <div className="demo-row" style={{ marginTop: 16 }}>
                <MonoTag>--bg</MonoTag>
                <MonoTag>--bg-elevated</MonoTag>
                <MonoTag>--surface-3</MonoTag>
              </div>
            </div>
          </div>
        </Section>

        {/* 11 — Cards */}
        <Section
          id="cards"
          index="11 · Components"
          title="Cards"
          description="Surface-1, hairline border, 16 radius. Selected cards lift one step and strengthen the border."
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card>
              <div className="t-h3">Simple card</div>
              <p className="t-caption" style={{ marginTop: 6 }}>
                For short descriptions and forms inside settings.
              </p>
            </Card>
            <Card>
              <span className="card-icon">
                <Folder size={18} strokeWidth={1.5} />
              </span>
              <div className="t-h3" style={{ marginTop: 12 }}>
                Resume
              </div>
              <div className="t-caption">8 types</div>
            </Card>
            <Card selected>
              <span className="card-icon">
                <Folder size={18} strokeWidth={1.5} />
              </span>
              <div className="t-h3" style={{ marginTop: 12 }}>
                Certificates
              </div>
              <div className="t-caption">4 types · selected</div>
            </Card>
          </div>
        </Section>

        {/* 12 — Table */}
        <Section
          id="table"
          index="12 · Components"
          title="Table"
          description="40px rows, 12px muted headers, hover on the row. The container is a surface-1 card."
        >
          <Table>
            <thead>
              <tr>
                <th>File</th>
                <th>User</th>
                <th>Updated</th>
                <th>Size</th>
              </tr>
            </thead>
            <tbody>
              {FILES.map((file) => (
                <tr key={file.name}>
                  <td>
                    <span className="cell-file">
                      <FileText size={15} strokeWidth={1.5} />
                      <span className="cell-strong">{file.name}</span>
                    </span>
                  </td>
                  <td>
                    <span className="cell-user">
                      <Avatar
                        size={20}
                        initials={file.initials}
                        label={file.user}
                      />
                      {file.user}
                    </span>
                  </td>
                  <td>
                    <span className="t-caption">{file.updated}</span>
                  </td>
                  <td>
                    <span className="t-caption tnum">{file.size}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Section>

        {/* 13 — Avatars */}
        <Section
          id="avatars"
          index="13 · Components"
          title="Avatars"
          description="A photo, initials or an icon. Sizes 20, 28 and 36."
        >
          <div className="demo-row" style={{ gap: 20 }}>
            <div className="flex items-center gap-4">
              <Avatar size={20} initials="M" label="Mega Jamal" />
              <Avatar size={28} initials="L" label="Lev Komtsev" />
              <Avatar size={36} initials="A" label="Anna Reed" />
            </div>
            <img
              className="avatar-img"
              src="/avatar.svg"
              width={28}
              height={28}
              alt="Portrait avatar"
            />
            <span style={{ color: 'var(--border-strong)' }}>·</span>
            <Avatar size={28} icon={Bot} label="Agent avatar" />
            <Avatar size={36} icon={Cpu} label="Local model avatar" />
          </div>

          <div style={{ marginTop: 18 }}>
            <div className="t-eyebrow" style={{ marginBottom: 8 }}>
              Agent mascots · exported from Maskot
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {AGENTS.map((agent) => (
                <div
                  key={agent.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 8,
                    minWidth: 0,
                    padding: '12px 6px',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--r-md)',
                    background: 'var(--surface-1)',
                    textAlign: 'center',
                  }}
                >
                  <img
                    src={`/agents/${agent.id}.svg`}
                    width={44}
                    height={44}
                    alt={`${agent.name} mascot`}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div className="t-body-2">{agent.name}</div>
                    <div
                      className="t-caption"
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {agent.role}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <p className="field-hint">
              Static SVG exports live in <code>public/agents</code>. The app
              renders the same engine live for status motion.
            </p>
          </div>
        </Section>

        {/* 14 — Chat */}
        <Section
          id="chat"
          index="14 · Chat"
          title="Chat primitives"
          description="Assistant text sits bare on --bg. User turns are flat surface-2 bubbles. Tool calls collapse into one quiet mono row."
        >
          <div className="chat-panel">
            <AssistantMessage time="12:04">
              <p>
                Plain text, no bubble. History stays on the server, so every
                device reads the same <InlineCode>state.db</InlineCode>.
              </p>
              <p style={{ marginTop: 8 }}>
                I can rename the session and keep the model pinned to{' '}
                <InlineCode>opencode-go</InlineCode>.
              </p>
            </AssistantMessage>

            <UserMessage>
              Summarize this week's open sessions, then rename this one.
            </UserMessage>

            <div>
              <ToolRow
                name="sessions.list"
                result="12 sessions"
                duration="0.4s"
              />
            </div>

            <Streaming />

            <div style={{ maxWidth: 560 }}>
              <CodeBlock
                language="ts"
                code={`// Rust core → SSE stream
for chunk in stream.chunks().await? {
  if chunk.starts_with(':') { continue } // keepalive
  emit("assistant.delta", chunk);
}`}
              />
            </div>
          </div>
        </Section>

        {/* 15 — Composer */}
        <Section
          id="composer"
          index="15 · Chat"
          title="Composer"
          description="A rounded surface, a grey attach circle, a borderless model pill and one white send circle. Send stays grey until there is text."
        >
          <div style={{ maxWidth: 720 }}>
            <Composer />
            <p className="field-hint">
              Enter sends · Shift + Enter adds a line · the pill scopes the model
              to this chat
            </p>
          </div>
        </Section>

        {/* 16 — Overlays */}
        <Section
          id="overlays"
          index="16 · Overlays"
          title="Floating layers"
          description="Glass is reserved for layers above content: menus, popovers, tooltips, modals, the palette and toasts. Never for sidebars or cards."
        >
          <div className="grid gap-4 md:grid-cols-2">
            <OverlayTile label="Dropdown menu">
              <DropdownMenu />
            </OverlayTile>
            <OverlayTile label="Context menu">
              <ContextMenu />
            </OverlayTile>
            <OverlayTile label="Tooltip">
              <TooltipBubble />
            </OverlayTile>
            <OverlayTile label="Popover">
              <PopoverCard />
            </OverlayTile>
            <OverlayTile label="Command palette" wide tall>
              <CommandPalette />
            </OverlayTile>
            <OverlayTile label="Modal">
              <ModalCard />
            </OverlayTile>
            <OverlayTile label="Toast">
              <ToastBar />
            </OverlayTile>
          </div>
        </Section>

        {/* 17 — States */}
        <Section
          id="states"
          index="17 · States"
          title="Interaction states"
          description="Hover, selection and focus are shown as forced specimens. Loading shimmers only on surface-2 skeletons."
        >
          <div className="grid gap-6 md:grid-cols-3">
            <Specimen label="Hover & selected rows">
              <div className="tree">
                <ul className="tree">
                  <li>
                    <button type="button" className="tree-item demo-hover">
                      <Folder size={15} strokeWidth={1.5} />
                      <span className="tree-label">Hover row</span>
                      <span className="tree-count tnum">3</span>
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className="tree-item demo-selected"
                    >
                      <Folder size={15} strokeWidth={1.5} />
                      <span className="tree-label">Selected row</span>
                      <span className="tree-count tnum">12</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" className="tree-item">
                      <Folder size={15} strokeWidth={1.5} />
                      <span className="tree-label">Default row</span>
                      <span className="tree-count tnum">4</span>
                    </button>
                  </li>
                </ul>
              </div>
            </Specimen>

            <Specimen label="Loading">
              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-2">
                  <span className="skeleton" style={{ height: 8, width: '72%' }} />
                  <span className="skeleton" style={{ height: 8, width: '46%' }} />
                  <span className="skeleton" style={{ height: 8, width: '60%' }} />
                </div>
                <span className="flex items-center gap-2">
                  <LoaderCircle
                    size={16}
                    strokeWidth={1.5}
                    className="spin"
                  />
                  <span className="t-caption">Connecting to the gateway…</span>
                </span>
              </div>
            </Specimen>

            <Specimen label="Error">
              <TextField
                className="is-error"
                defaultValue="not-a-valid-key"
                aria-invalid="true"
              />
              <FieldError>Rejected by the provider.</FieldError>
            </Specimen>
          </div>
        </Section>

        {/* 18 — Empty state */}
        <Section
          id="empty"
          index="18 · States"
          title="Empty state"
          description="One icon, one line, one ghost action. No illustrations."
        >
          <div className="empty">
            <Inbox size={32} strokeWidth={1.25} />
            <p className="t-body-2">No conversations yet</p>
            <Button variant="ghost" icon={Plus} style={{ marginTop: 4 }}>
              New chat
            </Button>
          </div>
        </Section>

        {/* 19 — Combination */}
        <Section
          id="combination"
          index="19 · Composition"
          title="Combination demo"
          description="A static mock of how the pieces meet: rail, sidebar with a tree, calm heading, soft cards and a quiet table."
        >
          <CombinationDemo />
        </Section>

        {/* 20 — Notes */}
        <Section
          id="notes"
          index="20 · Notes"
          title="Decisions not covered by the brief"
          description="Everything below is a deliberate call, open to revision before features start."
        >
          <ul
            className="flex flex-col gap-2"
            style={{ maxWidth: 720, margin: 0, padding: 0, listStyle: 'none' }}
          >
            {NOTES.map((note) => (
              <li key={note} className="t-body-2 flex gap-3">
                <span aria-hidden="true" style={{ color: 'var(--text-4)' }}>
                  —
                </span>
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </Section>
      </main>
    </div>
  )
}
