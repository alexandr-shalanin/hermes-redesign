# Master Design Prompt — Hermes Client

> You are the design engineer for a personal desktop client for Hermes Agent (Tauri v2 + React + TypeScript, Rust core).
> This file defines the **visual language** only. Do not build app screens, tabs or features yet.
> **Your first and only job right now:** build a single **Style Preview page** that shows every token and component from this document, side by side, so we can see how they match. Features will be specified later, one by one.

---

## 1. Design philosophy

- **Simple, never overloaded.** The opposite of Hermes's own UI. Every screen shows only what is needed right now; everything else is one click away (menus, popovers, command palette).
- **Breathing minimalism.** Generous spacing, few borders, few elements per row. When in doubt, remove.
- **Premium monochrome.** Black, white and greys only. Hierarchy comes from contrast, size, weight and spacing — not from color.
- **Cold frosted glass, sparingly.** Glass is a special material for floating layers, not a default background.
- **Quiet and precise.** Thin strokes, soft rounded type, subtle motion. Nothing shouts.

**Reference mood:** dark admin UI with a narrow icon rail, a secondary sidebar with a folder tree and count badges, a segmented control, large calm headings, soft dark cards, and a clean table (attached screenshot). Use it for *mood and density*, **not** as a layout to copy.

### Hard rules
- No emojis anywhere in the UI.
- No gradients on surfaces, buttons or message bubbles (the only allowed gradient is the subtle highlight inside glass, see §6).
- No brand accent color. Active/selected states use white/contrast, not blue/purple.
- Semantic colors (error, warning, success) only for status, small and muted, never decorative.
- No heavy drop shadows on flat surfaces. No neon, no glow.
- Never more than one primary (white) button in a view.

---

## 2. Color tokens

Dark is the primary theme. Light is a mirrored secondary theme. Define everything as CSS variables and use them everywhere (no hard-coded hex in components).

### Dark (default)
| Token | Value | Use |
|---|---|---|
| `--bg` | `#000000` | App background, main content |
| `--bg-elevated` | `#0B0B0C` | Sidebars, rail |
| `--surface-1` | `#121214` | Cards, table container, inputs |
| `--surface-2` | `#18181B` | Hover rows, segmented track |
| `--surface-3` | `#202024` | Selected row, active segment, badges |
| `--border` | `rgba(255,255,255,0.06)` | Dividers, card outlines |
| `--border-strong` | `rgba(255,255,255,0.10)` | Inputs, focused containers |
| `--text-1` | `#F5F5F7` | Headings, primary text |
| `--text-2` | `#A1A1A6` | Secondary text, labels |
| `--text-3` | `#6E6E73` | Placeholders, meta, tree lines' labels |
| `--text-4` | `#48484A` | Disabled, tree guide lines |
| `--inverse-bg` | `#F5F5F7` | Primary button background |
| `--inverse-text` | `#0A0A0A` | Primary button text |
| `--focus-ring` | `rgba(255,255,255,0.35)` | Keyboard focus |
| `--danger` | `#E5484D` (use at 80–90% opacity) | Errors, destructive actions |
| `--warning` | `#D9A441` | Warnings |
| `--success` | `#4CC38A` | Success / online dot |

### Light
| Token | Value |
|---|---|
| `--bg` | `#FFFFFF` |
| `--bg-elevated` | `#F7F7F8` |
| `--surface-1` | `#F2F2F4` |
| `--surface-2` | `#EBEBEE` |
| `--surface-3` | `#E2E2E6` |
| `--border` | `rgba(0,0,0,0.06)` |
| `--border-strong` | `rgba(0,0,0,0.10)` |
| `--text-1` | `#0A0A0A` |
| `--text-2` | `#5C5C61` |
| `--text-3` | `#8E8E93` |
| `--text-4` | `#C7C7CC` |
| `--inverse-bg` | `#0A0A0A` |
| `--inverse-text` | `#FFFFFF` |

Theme switch via `data-theme="dark|light"` on `<html>`, default follows the system.

---

## 3. Typography

```css
--font-sans: ui-rounded, "SF Pro Rounded", -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
--font-mono: "JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace;
```
- UI and content: **SF Pro Rounded** via `ui-rounded` (native on macOS, nothing to bundle).
- Code, IDs, paths, terminal output, token counts: **JetBrains Mono** (bundle it locally, weights 400 and 500).
- Enable `-webkit-font-smoothing: antialiased;` and `font-feature-settings: "tnum"` for numbers in badges and tables.

| Role | Size / line-height | Weight | Color |
|---|---|---|---|
| Display | 32 / 38 | 600 | `--text-1` |
| H1 (page title) | 24 / 30 | 600 | `--text-1` |
| H2 (section) | 19 / 26 | 600 | `--text-1` |
| H3 (card title) | 15 / 20 | 600 | `--text-1` |
| Body | 14 / 21 | 400 | `--text-1` |
| Body secondary | 14 / 21 | 400 | `--text-2` |
| Label / UI | 13 / 18 | 500 | `--text-2` |
| Caption / meta | 12 / 16 | 400 | `--text-3` |
| Mono code | 13 / 20 | 400 | `--text-1` |

Letter-spacing: `-0.01em` for H1/Display, `0` elsewhere. Never use all caps except very small section labels (11px, 500, `0.04em`, `--text-3`) — and use those rarely.

---

## 4. Spacing, radius, layout

- **4px grid.** Spacing scale: `2, 4, 8, 12, 16, 20, 24, 32, 40, 56, 72`.
- Page padding: 24–32px. Section gap: 40px. Gap inside cards: 12–16px.
- **Radius scale:** `--r-xs 6px` (badges), `--r-sm 8px` (rows, small buttons), `--r-md 12px` (inputs, buttons, segmented), `--r-lg 16px` (cards, popovers), `--r-xl 20px` (modals, composer), `--r-full 999px` (pills, avatars, circular icon buttons).
- **Layout skeleton for the preview** (not a final app layout): narrow icon rail (~64px) + secondary sidebar (~280px) + main area. Use it only to demonstrate how surfaces stack.
- Row heights: 32px (compact list), 40px (default list/table row), 44px (inputs/buttons default), 36px (small buttons).

---

## 5. Icons

- **Lucide** only (`lucide-react`). No other icon sets, no emojis.
- Stroke width **1.5** (1.75 at 16px if it looks too thin).
- Sizes: 16px (inline, rows), 18px (buttons, inputs), 20px (rail, headers).
- Default color `--text-2`; hover `--text-1`; active `--text-1`.
- Icon buttons: square or circle hit area 32–36px, no border, background appears only on hover (`--surface-2`).

---

## 6. Frosted glass (use sparingly)

Glass is cold, matte and quiet. **Only** for floating layers above content:
- Command palette, popovers, dropdown/context menus, tooltips
- Modals and sheets
- The floating chat composer (if it overlays content)
- Optional: sticky top header when content scrolls beneath it

**Never** for: sidebars, cards in a grid, table rows, the page background.

```css
.glass {
  background: rgba(22, 22, 26, 0.55);              /* light theme: rgba(255,255,255,0.6) */
  backdrop-filter: blur(24px) saturate(140%);
  -webkit-backdrop-filter: blur(24px) saturate(140%);
  border: 1px solid rgba(255,255,255,0.08);        /* light: rgba(0,0,0,0.06) */
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.06),          /* top edge highlight */
    0 12px 40px rgba(0,0,0,0.45);                  /* light: 0 12px 40px rgba(0,0,0,0.12) */
  border-radius: var(--r-lg);
}
```
Slightly cool tint (blue-grey, never colored). Keep text on glass at `--text-1` / `--text-2` for contrast. In Tauri on macOS, the window itself may use native vibrancy for the sidebar later — not part of this pass.

---

## 7. Elevation & borders

- Flat surfaces separate by **background step** (`--bg` → `--surface-1` → `--surface-2`), not by shadow.
- 1px `--border` hairlines for dividers and card outlines; drop them where spacing already separates.
- Shadows only on glass/floating layers (above).

---

## 8. Motion

- Durations: 120ms (hover, press), 180ms (popovers, segmented thumb), 240ms (modals, sheets).
- Easing: `cubic-bezier(0.2, 0.8, 0.2, 1)`.
- Popovers/modals: fade + scale from 0.98 + 4px translate.
- Press: scale 0.98. No bouncy springs, no long transitions.
- Respect `prefers-reduced-motion`.
- Streaming text: no typewriter animation per char; append chunks with a soft 120ms fade.

---

## 9. States

| State | Treatment |
|---|---|
| Hover | background `--surface-2`, text/icon to `--text-1` |
| Selected / active | background `--surface-3`, text `--text-1`, weight 500; in the rail, a 2–3px **white** indicator bar on the left edge |
| Focus (keyboard) | 2px `--focus-ring` outline, 2px offset |
| Disabled | 40% opacity, no hover |
| Loading | subtle shimmer on `--surface-2` skeletons, or a 16px Lucide `loader-circle` spinning |
| Error | `--danger` text + small icon, field border `--danger` at 60% |

---

## 10. Components to show on the Style Preview page

Build each as a small reusable React component using the tokens above, and display them in labeled sections. For each, show default / hover / active / disabled where it applies, in **both themes** (theme toggle at the top of the page).

1. **Color swatches** — every token with its name and value.
2. **Type scale** — every role from §3, plus a mono sample.
3. **Spacing & radius** — visual scale blocks.
4. **Icons** — a grid of ~24 Lucide icons we'll likely use (message-square, bot, settings, plus, search, folder, file, key-round, cpu, plug, brain, clock, terminal, sparkles, chevron-down, panel-left, more-horizontal, copy, check, x, trash-2, pencil, arrow-up, paperclip) at 16/18/20.
5. **Buttons** — primary (inverse white, max one per view), secondary (`--surface-2`), ghost, destructive (ghost with danger text), icon button (circle, borderless, grey fill on hover), small/default sizes.
6. **Inputs** — text input, search input with icon, textarea, select/dropdown, keyboard shortcut chip (mono, `--surface-3`).
7. **Segmented control** — two and three options, sliding thumb (`--surface-3` on `--surface-1` track).
8. **Toggle, checkbox, radio** — monochrome; "on" = white thumb track.
9. **Badges & counts** — count pill (tabular nums, `--surface-3`, `--text-2`), status dot (success/warning/danger), mono tag.
10. **Navigation** — icon rail with active indicator; sidebar list with section header, items, counts; **tree** with thin `--text-4` guide lines and nested indentation (like the reference).
11. **Cards** — simple card, card with icon/illustration slot + title + meta, selected card.
12. **Table** — header row (`--text-3`, 12px), 40px rows, file icon + name, avatar + user, hover state, inside a `--surface-1` container with `--r-lg`.
13. **Avatars** — image, initial letter in a circle, sizes 20/28/36.
14. **Chat primitives** — assistant message (no bubble, plain text on `--bg`), user message (flat `--surface-2` bubble, `--r-xl`, no gradient), tool-call row (collapsed, mono name, status icon), streaming indicator, code block (JetBrains Mono, `--surface-1`, copy button, language label), inline code.
15. **Composer** — rounded `--r-xl` container, textarea, a borderless grey filled circle `+` button on the left, model selector pill, send button (white circle with `arrow-up`, disabled = `--surface-3`).
16. **Floating layers (glass)** — dropdown menu, context menu with shortcuts, tooltip, popover, modal, command palette (search + grouped results), toast.
17. **Empty state** — one Lucide icon (32px, `--text-3`), one line of text, one ghost action. No illustrations, no emojis.
18. **Combination demo** — one small mock area (rail + sidebar + main with a heading, two cards and a short table) purely to show how everything matches together. Keep it static; no real routing or data.

---

## 11. Implementation notes

- Stack: React + TypeScript + Tailwind (map tokens into `tailwind.config` via CSS variables) inside the existing Tauri v2 app. The preview lives at a dev-only route, e.g. `/styleguide`.
- Put tokens in one file (`src/styles/tokens.css`) and fonts setup in one place.
- Components in `src/ui/` — small, unstyled-by-default logic, styled with tokens. No component library with its own visual style (Radix primitives are fine for behavior).
- Accessibility: contrast AA for body text, visible focus, every icon button has `aria-label`.
- Don't invent features, screens, or copy beyond what the preview needs. Use neutral placeholder text.

## 12. Deliverable for this step

1. `tokens.css` + Tailwind mapping.
2. The reusable components from §10.
3. The `/styleguide` page showing all of them in both themes.
4. A short note listing any decision you had to make that isn't covered here.

Then stop and wait for instructions on what to build.
