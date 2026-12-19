import { productParts } from '../lib/products'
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

// Static samples for the browser preview only. Live offers always come from the agent.
export function demoProducts(id: string, linksOnly: boolean): ChatMessage {
  const offers = [
    ['1101079840', 'Google Pixel 8a 8/128', '750', 'Минск, Московский', 'cd47dc8f-ec42-4b2f-8ce0-abf861aa9ee7', '8/128 ГБ'],
    ['1093671300', 'Google Pixel 8a', '800', 'Минск, Первомайский', '7df30304-427b-4ecd-965d-6d970e0af392', '8/128 ГБ'],
    ['1100508034', 'Google Pixel 8', '750', 'Речица, Гомельская область', 'd2d1e30a-fcca-42a6-addf-3f67fceab862'],
    ['1098516436', 'Google Pixel 8 Pro', '850', 'Минск, Фрунзенский', 'e4e60061-52aa-4617-a935-80d53d6cb550', '128 ГБ'],
    ['1094603979', 'Google Pixel 8 Pro Sky Blue', '799', 'Минск, Заводской', '24148bb6-0e0a-43d7-aeb5-e72801e6880e', '128 ГБ'],
    ['1098645678', 'Google Pixel 8 Hazel', '1 000', 'Минск, Октябрьский', '3ba0ec58-a7bb-47c0-9842-aa38730fb273', '8/128 ГБ'],
  ].map(([listing, title, price, city, photo, memory], index) => ({
    url: 'https://www.kufar.by/item/' + listing,
    brand: 'Google', title, price: price + ' BYN',
    image: 'https://rms.kufar.by/v1/' + (index ? 'list_thumbs_2x' : 'gallery') + '/adim1/' + photo + '.jpg',
    images: index ? [] : ['https://rms.kufar.by/v1/gallery/adim1/337ab33a-6b29-4bcb-983c-b7547891916f.jpg'],
    summary: index ? city : 'Самый доступный Pixel 8a в подборке',
    description: index ? title + ' на Куфаре. ' + city + '.' : 'Смартфон на Android с 8 ГБ оперативной и 128 ГБ встроенной памяти. Продавец находится в Московском районе Минска.',
    details: { 'Город': city, 'Память': memory, 'Площадка': 'Kufar' },
  }))
  const blocks = productParts(JSON.stringify(offers), linksOnly)
  if (!linksOnly) blocks.unshift({ kind: 'text', text: 'Пример подборки с Куфара. Цены и доступность могли измениться.' })
  return { id, role: 'assistant', timestamp: Date.now() / 1000, blocks }
}

export function demoConversations(showMessage = false) {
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
        images: [{ path: '/demo/photo-2.jpg', url: '/demo/photo-2.jpg' }],
      },
      {
        id: 'image-long',
        role: 'assistant',
        timestamp: now - 140,
        blocks: [{
          kind: 'text',
          text: 'Длинный ответ с фотографиями: если текста много, картинки показываются после него.\n\nКаждое изображение уменьшено, несколько штук выстраиваются друг за другом и не выходят за ширину сообщения. Никаких подписей и рамок вокруг картинок нет — только аккуратные миниатюры.\n\nПо клику любая картинка открывается в полном размере поверх интерфейса. Повторный клик по фону или клавиша Escape закрывают просмотр.',
        }],
        images: [
          { path: '/demo/photo-1.jpg', url: '/demo/photo-1.jpg' },
          { path: '/demo/photo-2.jpg', url: '/demo/photo-2.jpg' },
        ],
      },
      { id: 'products-request', role: 'user', timestamp: now - 20, blocks: [{ kind: 'text', text: 'Подбери Google Pixel 8 и 8a на Куфаре' }] },
      demoProducts('products', false),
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
  if (showMessage) {
    const task = 'Найди Google Pixel 8a на Куфаре'
    conversations['agent:hermes'].push(
      { id: 'relay-request', role: 'user', timestamp: now, blocks: [{ kind: 'text', text: 'Передай Scribe: ' + task }] },
      {
        id: 'relay-out', role: 'assistant', timestamp: now,
        blocks: [{ kind: 'text', text: 'Передаю поручение [@Scribe](#agent:preview-scribe).' }],
        handoff: { to: 'preview-scribe', text: task, state: 'answered' },
      },
    )
    conversations['agent:preview-scribe'].push(
      {
        id: 'relay-in', role: 'user', timestamp: now, fromAgent: { id: 'hermes', name: 'Hermes' },
        blocks: [],
      },
      demoProducts('relay-products', false),
    )
  }
  return conversations
}
