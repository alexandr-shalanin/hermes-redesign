import { defaultMascot } from './agentLook'
import type { Agent, ChatMessage } from './data'
import type { MascotLook } from '../mascot/mascot-types'

function demoAgent(name: string, role: string, shape: MascotLook['shape'], color: string): Agent {
  return {
    id: 'preview-' + name.toLowerCase(), name, role, tagline: role, greeting: role,
    initialStatus: 'idle',
    mascot: { ...defaultMascot(), shape, color },
  }
}

// Only the browser's explicit demo mode uses these conversations.
export const demoAgents = [
  demoAgent('Mia', 'Music curator', 'goutte', '#9754ed'),
  demoAgent('Kal', 'Daily planner', 'nuage', '#19bf87'),
  demoAgent('Scribe', 'Lab notes', 'squircle', '#ff8842'),
  demoAgent('Jacob', 'Video editor', 'triangle', '#ee5d97'),
  demoAgent('Bill', 'Market research', 'galet', '#15adcf'),
  demoAgent('Ada', 'Code review', 'fleur5', '#6371ea'),
  demoAgent('Pip', 'Travel planning', 'capsule', '#ef5448'),
]

export function demoConversations() {
  const now = Math.floor(Date.now() / 1000)
  const brief = new File([
    'Design review\n\n10:00   Walk through the new sidebar\n10:15   Review keyboard navigation\n10:25   Assign follow-ups',
  ], 'Review agenda.txt', { type: 'text/plain' })
  const conversations: Record<string, ChatMessage[]> = {
    'agent:hermes': [
      { id: 'review', role: 'user', timestamp: now - 540, blocks: [{ kind: 'text', text: 'What’s on the agenda for the design review tomorrow?' }] },
      { id: 'meeting', role: 'assistant', timestamp: now - 536, blocks: [{ kind: 'text', text: 'We’re starting at 10 with a walkthrough of the new sidebar. Mia is bringing the keyboard navigation notes.' }] },
      { id: 'timing', role: 'assistant', timestamp: now - 535, blocks: [{ kind: 'text', text: 'The last five minutes are for assigning follow-ups.' }] },
      { id: 'agenda', role: 'assistant', timestamp: now - 534, blocks: [], attachments: [{ name: brief.name, size: brief.size, type: brief.type, file: brief }] },
      { id: 'prep', role: 'user', timestamp: now - 180, blocks: [{ kind: 'text', text: 'Could you add a short checklist for the walkthrough?' }] },
      {
        id: 'checklist',
        role: 'assistant',
        timestamp: now - 176,
        blocks: [
          { kind: 'text', text: 'Added three things to check: switching agents, finding a recent request, and opening a shared file.' },
          {
            kind: 'artifact',
            artifact: {
              name: 'Design review checklist.html',
              title: 'Design review checklist',
              html: `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Design review checklist</title></head><body><h1>Design review checklist</h1><p>Three quick checks for tomorrow's walkthrough.</p><ol><li><strong>Switching agents.</strong> Does the sidebar keep the active row clear while collapsed?</li><li><strong>Recent requests.</strong> Can every recent prompt jump back to its message?</li><li><strong>Shared files.</strong> Do attachments open cleanly from the inspector library?</li></ol></body></html>`,
            },
          },
        ],
      },
      {
        id: 'image-short',
        role: 'assistant',
        timestamp: now - 150,
        blocks: [{ kind: 'text', text: 'Вот картинка — пользуйся.' }],
        images: [{ path: '/agents/iris.svg', url: '/agents/iris.svg' }],
      },
      {
        id: 'image-long',
        role: 'assistant',
        timestamp: now - 140,
        blocks: [{
          kind: 'text',
          text: 'Небольшая подборка визуальных заметок по итогам ревью. Здесь достаточно длинный ответ, поэтому изображения показываются после текста, без подписей и без рамок.\n\nКаждое изображение уменьшено, несколько штук переносятся на новую строку и не выходят за ширину сообщения. Никаких заголовков и обводок у картинок нет — только аккуратные миниатюры.\n\nПо клику любая картинка открывается в полном размере поверх интерфейса. Повторный клик по фону или клавиша Escape закрывают просмотр.',
        }],
        images: [
          { path: '/agents/iris.svg', url: '/agents/iris.svg' },
          { path: '/agents/nova.svg', url: '/agents/nova.svg' },
          { path: '/agents/ada.svg', url: '/agents/ada.svg' },
        ],
      },
    ],
  }
  const previews = [
    'I added six tracks to Night Drive.',
    'Your afternoon is clear after 3.',
    'The report is ready for review.',
    'I trimmed the intro to 12 seconds.',
    'Two listings are within budget.',
    'All checks passed on the last build.',
    'The train leaves at 8:45.',
  ]
  demoAgents.forEach((agent, index) => {
    conversations[`agent:${agent.id}`] = [{
      id: agent.id, role: 'assistant', timestamp: now - (index + 1) * 1120,
      blocks: [{ kind: 'text', text: previews[index] }],
    }]
  })
  return conversations
}
