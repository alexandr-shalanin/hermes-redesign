import { useState } from 'react'
import { Palette, RotateCcw, Type } from 'lucide-react'
import { Button } from '../../ui/Button'
import { Segmented } from '../../ui/Segmented'
import { FONT_RANGE, SCALE_RANGE } from '../../lib/useAppearance'
import type { Appearance } from '../../lib/useAppearance'
import type { useWallpapers } from '../../lib/useWallpapers'
import type { ResolvedTheme, ThemePref } from '../../lib/useTheme'
import { AppearanceSlider } from './AppearanceSlider'
import { ClassicThemesPanel } from './ClassicThemesPanel'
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
  const [panel, setPanel] = useState<(typeof APPEARANCE_PANELS)[number]['value']>('general')

  return (
    <div className="appearance">
      <h2 className="t-h2">Appearance</h2>
      <div className="appearance-nav">
        <Segmented label="Appearance sections" full options={APPEARANCE_PANELS} value={panel} onChange={setPanel} />
      </div>

      {panel === 'general' ? (
        <>
          <section className="settings-card">
            <h3 className="t-h3">Display mode</h3>
            <Segmented label="Display mode" full options={DISPLAY_MODES} value={pref} onChange={onPrefChange} />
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
        <section className="settings-card appearance-empty">
          <Palette size={22} strokeWidth={1.5} aria-hidden="true" />
          <div className="settings-card-head">
            <h3 className="t-h3">Custom themes</h3>
            <p className="t-caption">No custom themes available yet.</p>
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
