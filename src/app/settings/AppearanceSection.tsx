import { useState } from 'react'
import { Check, RotateCcw, Type } from 'lucide-react'
import { Button } from '../../ui/Button'
import { Segmented } from '../../ui/Segmented'
import { APP_ICONS } from '../../lib/appIcons'
import { CUSTOM_THEMES } from '../../lib/customThemes'
import { FONT_RANGE, SCALE_RANGE } from '../../lib/useAppearance'
import type { Appearance } from '../../lib/useAppearance'
import type { useWallpapers } from '../../lib/useWallpapers'
import type { ResolvedTheme, ThemePref } from '../../lib/useTheme'
import { AppearanceSlider } from './AppearanceSlider'
import { ClassicThemesPanel } from './ClassicThemesPanel'
import { ThemeChoice } from './ThemeChoice'
import { WallpapersPanel } from './WallpapersPanel'

const DISPLAY_MODES = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const

const APPEARANCE_PANELS = [
  { value: 'general', label: 'General' },
  { value: 'classic', label: 'Classic themes' },
  { value: 'custom', label: 'Custom themes' },
  { value: 'wallpapers', label: 'Wallpapers' },
] as const

interface AppearanceSectionProps {
  pref: ThemePref
  resolved: ResolvedTheme
  onPrefChange: (pref: ThemePref) => void
  appearance: Appearance
  onAppearanceChange: (patch: Partial<Appearance>) => void
  wallpapers: ReturnType<typeof useWallpapers>
}

export function AppearanceSection({
  pref, resolved, onPrefChange, appearance, onAppearanceChange, wallpapers,
}: AppearanceSectionProps) {
  const desktop = '__TAURI_INTERNALS__' in window
  const [panel, setPanel] = useState<(typeof APPEARANCE_PANELS)[number]['value']>('general')

  return (
    <div className="appearance">
      {desktop && <div className="appearance-nav">
        <Segmented label="Appearance sections" full options={APPEARANCE_PANELS} value={panel} onChange={setPanel} />
      </div>}

      {panel === 'general' ? (
        <>
          <section className="settings-card">
            <h3 className="t-h3">Display mode</h3>
            <Segmented label="Display mode" full options={desktop ? DISPLAY_MODES : DISPLAY_MODES.slice(1)} value={pref} onChange={onPrefChange} />
          </section>
          {!desktop && <section className="settings-card">
            <h3 className="t-h3">Message font</h3>
            <Segmented label="Message font" full options={[{value:'standard',label:'Standard'},{value:'serif',label:'Serif'}] as const}
              value={appearance.messageFont ?? 'standard'} onChange={messageFont=>onAppearanceChange({messageFont})}/>
            <h3 className="t-h3">Provider icons</h3>
            <Segmented label="Provider icons" full options={[{value:'on',label:'Show'},{value:'off',label:'Hide'}] as const}
              value={appearance.providerIcons === false ? 'off' : 'on'} onChange={value=>onAppearanceChange({providerIcons:value==='on'})}/>
          </section>}
          <section className="settings-card">
            <div className="settings-card-head">
              <h3 className="t-h3">App icon</h3>
              <p className="t-caption">Choose the icon Hermes uses on this device.</p>
            </div>
            <div className="appearance-icon-grid" role="group" aria-label="App icon">
              {APP_ICONS.map((icon) => {
                const selected = appearance.appIcon === icon.id
                return (
                  <button
                    key={icon.id}
                    type="button"
                    className="appearance-choice"
                    aria-pressed={selected}
                    title={icon.label}
                    onClick={() => onAppearanceChange({ appIcon: icon.id })}
                  >
                    <span className="appearance-icon-sample">
                      <img src={icon.src} alt="" draggable={false} />
                    </span>
                    <span className="appearance-choice-label">
                      <span>{icon.label}</span>
                      {selected ? <Check size={16} aria-hidden="true" /> : null}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
          <section className="settings-card">
            <div className="appearance-heading">
              <h3 className="t-h3">Text and scale</h3>
              <Button size="sm" variant="ghost" icon={RotateCcw}
                disabled={appearance.fontSize === 100 && appearance.uiScale === 100}
                onClick={() => onAppearanceChange({ fontSize: 100, uiScale: 100 })}
              >
                Reset
              </Button>
            </div>
            <AppearanceSlider
              label="Font size" value={appearance.fontSize} {...FONT_RANGE}
              onChange={(fontSize) => onAppearanceChange({ fontSize })}
            />
            <AppearanceSlider
              label="Interface scale" value={appearance.uiScale} {...SCALE_RANGE}
              onChange={(uiScale) => onAppearanceChange({ uiScale })}
            />
            <div className="appearance-text-example">
              <Type size={18} aria-hidden="true" />
              <p>Hi. What would you like to work on today?</p>
            </div>
          </section>
        </>
      ) : null}

      {panel === 'classic' ? (
        <ClassicThemesPanel appearance={appearance} resolved={resolved} onChange={onAppearanceChange} />
      ) : null}

      {panel === 'custom' ? (
        <section className="settings-card">
          <div className="appearance-theme-grid" role="group" aria-label="Custom theme">
            {CUSTOM_THEMES.map(({ id, name }) => (
              <ThemeChoice
                key={id}
                theme={id}
                label={name}
                swatches={['var(--bg)', 'var(--surface-3)', 'var(--inverse-bg)', 'var(--text-1)']}
                selected={appearance.customTheme === id}
                onSelect={() => onAppearanceChange({ customTheme: appearance.customTheme === id ? null : id })}
              />
            ))}
          </div>
        </section>
      ) : null}

      {panel === 'wallpapers' ? (
        <WallpapersPanel
          library={wallpapers}
          selectedId={appearance.wallpaperId}
          onSelect={(wallpaperId) => onAppearanceChange({ wallpaperId })}
        />
      ) : null}
    </div>
  )
}
