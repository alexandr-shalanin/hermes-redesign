import { uiText } from '../lib/language'
import { Settings } from 'lucide-react'

interface AccountRowProps {
  name?: string
  onOpenSettings: () => void
}

export function AccountRow({ name = 'Alexandr Shalanin', onOpenSettings }: AccountRowProps) {
  return (
    <div className="account-row">
      <img className="account-avatar" src="/avatar.svg" width={28} height={28} alt="" />
      <span className="account-name">{name}</span>
      <button
        type="button"
        className="head-circle"
        aria-label={uiText("Settings")}
        onClick={onOpenSettings}
      >
        <Settings size={16} strokeWidth={1.5} />
      </button>
    </div>
  )
}
