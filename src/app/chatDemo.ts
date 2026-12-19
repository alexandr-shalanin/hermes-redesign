import { MODEL_GROUPS, ORCHESTRATOR_PROVIDER } from './data'
import type { ChatMessage, ChatModel, ModelGroup } from './data'

export function demoContext(messages: ChatMessage[], liveText = '') {
  const encoder = new TextEncoder()
  const characters = messages.reduce((total, message) => total + message.blocks.reduce((length, block) => {
    const text = block.kind === 'text'
      ? block.text
      : block.kind === 'code'
        ? block.code
        : block.kind === 'artifact'
          ? block.artifact.html
          : block.kind === 'products' ? JSON.stringify(block.items) : block.result
    return length + encoder.encode(text).length
  }, 0), encoder.encode(liveText).length)

  const limit = 32_768
  return { limit, used: Math.min(limit, Math.ceil(characters / 4)), estimated: true }
}

export const DEMO_CHAT_MODELS: ModelGroup[] = [
  ...MODEL_GROUPS.map((group) => group.provider === 'Hermes'
    ? { ...group, provider: 'Default', models: group.models.map((model) => ({ ...model, label: 'Default model' })) }
    : group),
  {
    provider: 'Orchestrator',
    providerId: ORCHESTRATOR_PROVIDER,
    models: [{ id: 'demo-panel', label: 'Balanced panel', note: 'Two reviewers and a synthesizer' }],
  },
]

export function demoReply(model: ChatModel, attachmentCount: number) {
  if (attachmentCount) {
    return {
      text: `The demo composer received ${attachmentCount === 1 ? '1 attachment' : `${attachmentCount} attachments`}. ` +
        'Files are shown on your message. Dictation puts words into the editable draft so you can check them before sending.',
      interval: 80,
    }
  }
  if (model.provider === ORCHESTRATOR_PROVIDER) {
    return {
      text: [
        'The sample reviewers explored two approaches. One focused on daily conversation, the other on spaced repetition.',
        '**Combined recommendation.** Spend ten minutes reviewing phrases, then try them in a short conversation. Keep a note of anything you had to look up and practice it tomorrow.',
      ].join('\n\n'),
      interval: 60,
    }
  }
  return {
    text: `This is a demo reply with **${model.label || model.id}** selected. Connect a gateway in Settings for live replies.`,
    interval: 60,
  }
}
