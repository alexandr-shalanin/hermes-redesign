import { uiText } from '../lib/language'
import { useState } from 'react'
import {
  Bot,
  Clock,
  FileText,
  Folder,
  MessageSquare,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Tag,
} from 'lucide-react'
import { BrandMark } from './BrandMark'
import { IconButton } from './IconButton'
import { Segmented } from './Segmented'
import { Button } from './Button'
import { Card } from './Card'
import { Table } from './Table'
import { Avatar } from './Avatar'
import type { IconComponent } from './types'

/* ------------------------------- Rail ------------------------------- */

const RAIL_ITEMS: { icon: IconComponent; label: string }[] = [
  { icon: MessageSquare, label: 'Chat' },
  { icon: Bot, label: 'Agents' },
  { icon: Folder, label: 'Workspace' },
  { icon: Clock, label: 'Routines' },
]

export function Rail({ showMark }: { showMark?: boolean }) {
  const [active, setActive] = useState(0)

  return (
    <nav className="rail" aria-label={uiText("Primary")}>
      {showMark ? (
        <span className="text-t1" style={{ marginBottom: 6 }}>
          <BrandMark size={24} />
        </span>
      ) : null}
      {RAIL_ITEMS.map((item, index) => {
        const Icon = item.icon
        return (
          <button
            key={item.label}
            type="button"
            className={`rail-btn${index === active ? ' is-active' : ''}`}
            aria-label={item.label}
            aria-current={index === active ? 'page' : undefined}
            onClick={() => setActive(index)}
          >
            <Icon size={20} strokeWidth={1.5} />
          </button>
        )
      })}
      <span style={{ flex: 1 }} />
      <button type="button" className="rail-btn" aria-label={uiText("Settings")}>
        <Settings size={20} strokeWidth={1.5} />
      </button>
    </nav>
  )
}

/* ------------------------------- Tree ------------------------------- */

export interface TreeNode {
  label: string
  count?: number
  icon?: 'folder' | 'file' | 'tag'
  children?: TreeNode[]
}

const FOLDER_TREE: TreeNode[] = [
  {
    label: 'Portfolio',
    count: 12,
    children: [
      {
        label: 'Resume',
        count: 8,
        children: [{ label: 'Uploaded', count: 8, icon: 'file' }],
      },
      { label: 'Awards', count: 1, icon: 'folder' },
      { label: 'Certificates', count: 4, icon: 'folder' },
    ],
  },
  {
    label: 'Schedule',
    children: [
      {
        label: 'Classes',
        children: [
          { label: 'Extracurricular' },
          { label: 'Study plan' },
        ],
      },
    ],
  },
  {
    label: 'Work types',
    children: [{ label: 'Report form' }],
  },
]

const TAG_TREE: TreeNode[] = [
  { label: 'design', count: 4, icon: 'tag' },
  { label: 'docs', count: 2, icon: 'tag' },
  { label: 'screens', count: 6, icon: 'tag' },
  { label: 'legal', count: 1, icon: 'tag' },
]

function TreeItem({
  node,
  selected,
  onSelect,
}: {
  node: TreeNode
  selected: string
  onSelect: (label: string) => void
}) {
  const Glyph: IconComponent =
    node.icon === 'tag'
      ? Tag
      : node.icon === 'file'
        ? FileText
        : node.icon === 'folder' || node.children
          ? Folder
          : FileText

  return (
    <li>
      <button
        type="button"
        className={`tree-item${selected === node.label ? ' is-selected' : ''}`}
        aria-current={selected === node.label ? 'page' : undefined}
        onClick={() => onSelect(node.label)}
      >
        <Glyph size={15} strokeWidth={1.5} />
        <span className="tree-label">{node.label}</span>
        {node.count !== undefined ? (
          <span className="tree-count tnum">{node.count}</span>
        ) : null}
      </button>
      {node.children ? (
        <ul className="tree-children">
          {node.children.map((child) => (
            <TreeItem
              key={child.label}
              node={child}
              selected={selected}
              onSelect={onSelect}
            />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

export function Sidebar({
  title = 'Workspace',
  className = '',
}: {
  title?: string
  className?: string
}) {
  const [group, setGroup] = useState<'folders' | 'tags'>('folders')
  const [selected, setSelected] = useState('Portfolio')
  const tree = group === 'folders' ? FOLDER_TREE : TAG_TREE

  return (
    <aside className={`sidebar ${className}`.trim()}>
      <div className="sidebar-head">
        <span className="t-h3">{title}</span>
        <div className="sidebar-actions">
          <IconButton small label={uiText("New item")}>
            <Plus size={16} strokeWidth={1.5} />
          </IconButton>
          <IconButton small label={uiText("Collapse sidebar")}>
            <PanelLeft size={16} strokeWidth={1.5} />
          </IconButton>
        </div>
      </div>
      <div className="sidebar-body">
        <div className="field-wrap" style={{ marginBottom: 10 }}>
          <Search size={15} strokeWidth={1.5} />
          <input
            className="field field-sm"
            placeholder={uiText("Search")}
            aria-label={uiText("Search workspace")}
          />
        </div>
        <Segmented
          full
          label={uiText("Group by")}
          value={group}
          onChange={setGroup}
          options={[
            { value: 'folders', label: 'Folders' },
            { value: 'tags', label: 'Tags' },
          ]}
        />
        <div style={{ marginTop: 10 }}>
          <ul className="tree">
            {tree.map((node) => (
              <TreeItem
                key={node.label}
                node={node}
                selected={selected}
                onSelect={setSelected}
              />
            ))}
          </ul>
        </div>
      </div>
    </aside>
  )
}

/* -------------------------- Combination demo ------------------------ */

const DEMO_CARDS = [
  { title: 'Resume', meta: '8 types' },
  { title: 'Awards', meta: '1 type' },
  { title: 'Certificates', meta: '4 types' },
]

export function CombinationDemo() {
  return (
    <div className="demo-frame">
      <Rail showMark />
      <Sidebar title="Portfolio" className="demo-side" />
      <div className="demo-main">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="t-h1">Portfolio</h3>
            <p className="t-caption" style={{ marginTop: 2 }}>
              12 folders · updated 4m ago
            </p>
          </div>
          <Button size="sm" variant="secondary" icon={Plus}>
            {uiText("New")}
          </Button>
        </div>

        <div className="demo-cards" style={{ marginTop: 16 }}>
          {DEMO_CARDS.map((item) => (
            <Card key={item.title}>
              <span className="card-icon">
                <Folder size={18} strokeWidth={1.5} />
              </span>
              <div className="t-h3" style={{ marginTop: 12 }}>
                {item.title}
              </div>
              <div className="t-caption">{item.meta}</div>
            </Card>
          ))}
        </div>

        <div
          className="flex items-center justify-between"
          style={{ marginTop: 20, marginBottom: 8 }}
        >
          <h4 className="t-h3">Recent uploads</h4>
          <span className="t-caption">{uiText("View all")}</span>
        </div>

        <Table className="demo-table">
          <thead>
            <tr>
              <th>{uiText("File")}</th>
              <th>{uiText("User")}</th>
              <th>{uiText("Updated")}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <span className="cell-file">
                  <FileText size={15} strokeWidth={1.5} />
                  team-spirit-breaker.pdf
                </span>
              </td>
              <td>
                <span className="cell-user">
                  <Avatar size={20} initials="M" label="mega jamal" />
                  mega_jamal@gmail.com
                </span>
              </td>
              <td className="t-caption">2h ago</td>
            </tr>
            <tr>
              <td>
                <span className="cell-file">
                  <FileText size={15} strokeWidth={1.5} />
                  concept-design.fig
                </span>
              </td>
              <td>
                <span className="cell-user">
                  <Avatar size={20} initials="L" label="lekomtsev" />
                  lekomtsev@yandex.ru
                </span>
              </td>
              <td className="t-caption">{uiText("Yesterday")}</td>
            </tr>
            <tr>
              <td>
                <span className="cell-file">
                  <FileText size={15} strokeWidth={1.5} />
                  session-notes.md
                </span>
              </td>
              <td>
                <span className="cell-user">
                  <Avatar size={20} initials="A" label="anna reed" />
                  anna.reed@gmail.com
                </span>
              </td>
              <td className="t-caption">2d ago</td>
            </tr>
          </tbody>
        </Table>
      </div>
    </div>
  )
}
