import { uiText } from '../lib/language'
import type { ChatMessage } from './data'

// Keep line breaks and omit filenames when recalling the last typed prompt.
export function previousRequest(messages: ChatMessage[]) {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'user') continue
    const text = messages[i].blocks.map(block => block.kind === 'text' ? block.text : '').join('\n')
    if (text.trim()) return text
  }
  return ''
}

const banner = [
  '██  ██ ██████ █████  ██    ██ ██████  █████',
  '██  ██ ██     ██  ██ ███  ███ ██     ██    ',
  '██████ █████  █████  ██ ██ ██ █████   ████ ',
  '██  ██ ██     ██  ██ ██    ██ ██         ██',
  '██  ██ ██████ ██  ██ ██    ██ ██████ █████ ',
].join('\n')

export function CommandIntro({ agent }: { agent?: string }) {
  return (
    <div className="command-intro">
      <div>Hermes Desktop [Version {__APP_VERSION__}]</div>
      <div>{'C:\\>hermes.exe'}{agent ? ' /agent "' + agent + '"' : ''}</div>
      <pre aria-hidden="true">{banner}</pre>
      <div>{agent || 'Hermes'} {uiText("ready. Type a message and press ENTER.")}</div>
      <div>{uiText("Press F1 for help.")}</div>
    </div>
  )
}
