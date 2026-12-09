import { Bot, MessageSquare, Moon, Settings, Sun } from 'lucide-react'
import { BrandMark } from '../ui/BrandMark'
import type { ResolvedTheme } from '../lib/useTheme'

export type AppTab = 'chats' | 'agents' | 'settings'

interface AppRailProps {
  tab: AppTab
  resolved: ResolvedTheme
  onTabChange: (tab: AppTab) => void
  onToggleTheme: () => void
}

export function AppRail({
  tab,
  resolved,
  onTabChange,
  onToggleTheme,
}: AppRailProps) {
  const dark = resolved === 'dark'

  return (
    <nav className="rail" aria-label="Primary">
      <div className="rail-drag" data-tauri-drag-region aria-hidden="true" />
      <a className="rail-brand" href="/" aria-label="Hermes home">
        <BrandMark size={24} />
      </a>
      <button
        type="button"
        className={`rail-btn${tab === 'chats' ? ' is-active' : ''}`}
        aria-label="Chats"
        aria-current={tab === 'chats' ? 'page' : undefined}
        onClick={() => onTabChange('chats')}
      >
        <MessageSquare size={20} strokeWidth={1.5} />
      </button>
      <button
        type="button"
        className={`rail-btn${tab === 'agents' ? ' is-active' : ''}`}
        aria-label="Agents"
        aria-current={tab === 'agents' ? 'page' : undefined}
        onClick={() => onTabChange('agents')}
      >
        <Bot size={20} strokeWidth={1.5} />
      </button>
      <button
        type="button"
        className={`rail-btn${tab === 'settings' ? ' is-active' : ''}`}
        aria-label="Settings"
        aria-current={tab === 'settings' ? 'page' : undefined}
        onClick={() => onTabChange('settings')}
      >
        <Settings size={20} strokeWidth={1.5} />
      </button>
      <span style={{ flex: 1 }} />
      <button
        type="button"
        className="rail-btn"
        aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
        title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
        onClick={onToggleTheme}
      >
        {dark ? (
          <Sun size={20} strokeWidth={1.5} />
        ) : (
          <Moon size={20} strokeWidth={1.5} />
        )}
      </button>
    </nav>
  )
}
