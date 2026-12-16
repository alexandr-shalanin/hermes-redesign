import { uiText } from '../lib/language'
import { useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { toggleLanguage, useLanguage } from '../lib/language'
import { Check, ChevronDown, Languages, Moon, Settings, Sun } from 'lucide-react'
import type { ResolvedTheme } from '../lib/useTheme'
import { getUiScale } from '../lib/useAppearance'

export type AppTab = 'chats' | 'agents' | 'settings'

interface AppNavigationProps {
  tab: AppTab
  resolved: ResolvedTheme
  onTabChange: (tab: AppTab) => void
  onToggleTheme: () => void
}

const modeLabels = { chats: 'Chats', agents: 'Agents', settings: 'Settings' } as const
const chatModes = ['chats', 'agents'] as const

export function AppNavigation({
  tab,
  resolved,
  onTabChange,
  onToggleTheme,
}: AppNavigationProps) {
  const language = useLanguage()
  const menuId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const dark = resolved === 'dark'
  const ThemeIcon = dark ? Sun : Moon

  function placeMenu(trigger: HTMLButtonElement) {
    const menu = menuRef.current
    if (!menu || menu.matches(':popover-open')) return
    const { left, bottom } = trigger.getBoundingClientRect()
    const scale = getUiScale()
    menu.style.left = `${Math.max(8, left / scale)}px`
    menu.style.setProperty('--app-nav-menu-top', `${bottom / scale + 6}px`)
  }

  function choose(action: () => void) {
    menuRef.current?.hidePopover()
    action()
  }

  function changeTab(next: AppTab) {
    choose(() => {
      if (next !== tab) onTabChange(next)
    })
  }

  function navigateMenu(event: KeyboardEvent<HTMLDivElement>) {
    const menu = event.currentTarget
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      menu.hidePopover()
      triggerRef.current?.focus({ preventScroll: true })
      return
    }
    if (event.key === 'Tab') {
      menu.hidePopover()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return

    event.preventDefault()
    const items = [...menu.querySelectorAll<HTMLButtonElement>('button')]
    const current = items.findIndex((item) => item === document.activeElement)
    const last = items.length - 1
    let next = 0
    if (event.key === 'End') next = last
    if (event.key === 'ArrowUp') next = current > 0 ? current - 1 : last
    if (event.key === 'ArrowDown') next = current < last ? current + 1 : 0
    items[next]?.focus()
  }

  return (
    <nav className="app-navigation" aria-label={uiText("Primary")}>
      <button
        ref={triggerRef}
        type="button"
        className="app-navigation-trigger"
        title={uiText("Switch view")}
        aria-haspopup="menu"
        aria-controls={menuId}
        aria-expanded={open}
        popoverTarget={menuId}
        onClick={(event) => placeMenu(event.currentTarget)}
      >
        {uiText(modeLabels[tab])}
        <ChevronDown size={15} strokeWidth={1.7} aria-hidden="true" />
      </button>
      <div
        id={menuId}
        ref={menuRef}
        className="app-navigation-menu glass menu"
        popover="auto"
        role="menu"
        aria-label={uiText("Switch view")}
        onToggle={(event) => {
          const visible = event.newState === 'open'
          setOpen(visible)
          if (visible) {
            event.currentTarget.querySelector<HTMLButtonElement>('[aria-checked="true"], [aria-current="page"]')
              ?.focus({ preventScroll: true })
          }
        }}
        onKeyDown={navigateMenu}
      >
        {chatModes.map((mode) => (
          <button
            key={mode}
            type="button"
            className="menu-item app-navigation-mode"
            role="menuitemradio"
            tabIndex={-1}
            aria-checked={tab === mode}
            onClick={() => changeTab(mode)}
          >
            {uiText(modeLabels[mode])}
            {tab === mode ? <Check size={15} strokeWidth={1.8} aria-hidden="true" /> : null}
          </button>
        ))}
        <div className="menu-sep" role="separator" />
        <button
          type="button"
          className="menu-item"
          role="menuitem"
          tabIndex={-1}
          aria-current={tab === 'settings' ? 'page' : undefined}
          onClick={() => changeTab('settings')}
        >
          <Settings size={15} strokeWidth={1.5} aria-hidden="true" />
          {uiText("Settings")}
        </button>
        <button
          type="button"
          className="menu-item"
          role="menuitem"
          tabIndex={-1}
          aria-label={dark ? uiText('Switch to light theme') : uiText('Switch to dark theme')}
          onClick={() => choose(onToggleTheme)}
        >
          <ThemeIcon size={15} strokeWidth={1.5} aria-hidden="true" />
          {dark ? uiText('Light theme') : uiText('Dark theme')}
        </button>
        <button type="button" className="menu-item" role="menuitem" tabIndex={-1}
          onClick={() => choose(toggleLanguage)}>
          <Languages size={15} strokeWidth={1.5} aria-hidden="true" />
          {language === 'ru' ? 'English' : 'Русский'}
        </button>
      </div>
    </nav>
  )
}
