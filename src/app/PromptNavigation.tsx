import { useLayoutEffect, useRef, useState } from 'react'
import { getUiScale } from '../lib/useAppearance'
import type { ChatMessage } from './data'

export interface ChatPrompt {
  id: string
  text: string
  reply: string
}

interface ChatTopic extends ChatPrompt {
  promptIds: string[]
}

const topicChange = /^(?:new topic|different topic|unrelated question|switch(?:ing)? topics|on another note|другая тема|новая тема|сменим тему|отдельный вопрос|теперь (?:про|о)|перейд[её]м к)(?=[\s:,.!?—–-]|$)/iu
const followUp = /^(?:also|and also|follow[- ]up|one more thing|continue|и ещ[её]|ещ[её]|также|туда же|то же самое|а здесь|а тут|а это|уточни|поясни|продолжай)(?=[\s:,.!?—–-]|$)/iu
const commonWords = new Set((
  'about also and any are can chat could done does for from give have here how its just like make message more need now one only our please really reply same should some ' +
  'tell than that the them then there these thing this those too use want was were what when where which who why will with would yes you your hello thanks ' +
  'без будет было ведь вот выбери где давай даже для если есть еще замени заменить или как какой какая какие когда короче кто мне можно надо нам нет них они оно оставь ответ ' +
  'пожалуйста подбери покажи поменяй потом почему привет просто сам свое сделай сейчас скажи сообщение спасибо такой также там тоже только тут ' +
  'смени сменить убери убрать уже что это этой этот эту'
).split(' '))

export function collectChatPrompts(messages: ChatMessage[]) {
  const prompts: ChatPrompt[] = []
  for (const message of messages) {
    const text = message.blocks
      .map((block) => block.kind === 'text' ? block.text : block.kind === 'code' ? block.code : '')
      .filter(Boolean)
      .join(' ')
    if (message.role === 'user') {
      prompts.push({
        id: message.id,
        text: [text, ...(message.attachments?.map((item) => item.name) ?? [])].join(' ').replace(/\s+/gu, ' ').trim() || 'Message',
        reply: '',
      })
    } else {
      const prompt = prompts.at(-1)
      if (prompt && prompt.reply.length < 280 && !message.error && text.trim()) {
        prompt.reply = [prompt.reply, text].join(' ').replace(/\s+/gu, ' ').trim().slice(0, 281)
      }
    }
  }
  return prompts
}

function topicWords(text: string) {
  const words = text.toLowerCase().replace(/ё/g, 'е').match(/\p{L}{3,}/gu) ?? []
  return new Set(words.filter((word) => !commonWords.has(word)).map((word) => {
    const stem = /^[а-я]+$/u.test(word)
      ? word.replace(/(?:иями|ами|ями|ого|его|ому|ему|ыми|ими|ах|ях|ом|ем|ой|ая|ое|ую|ые|ий|ый|ть|[аеёиоуыюя])$/u, '')
      : word.replace(/(?:ing|ed|s)$/u, '')
    return stem.length >= 3 ? stem : word
  }))
}

function overlaps(words: Set<string>, related: Set<string>) {
  const needed = words.size < 4 ? 1 : 2
  let matches = 0
  for (const word of words) {
    if (related.has(word) && ++matches >= needed) return true
  }
  return false
}

export function collectChatTopics(prompts: ChatPrompt[]) {
  const topics: ChatTopic[] = []
  let currentWords = new Set<string>()
  let previousReply = ''

  for (const prompt of prompts) {
    const words = topicWords(prompt.text)
    const current = topics.at(-1)
    const changed = topicChange.test(prompt.text) || (
      currentWords.size > 0 && words.size > 1 && !followUp.test(prompt.text)
      && !overlaps(words, currentWords) && !overlaps(words, topicWords(previousReply))
    )

    if (!current || changed) {
      topics.push({ ...prompt, promptIds: [prompt.id] })
      currentWords = words
    } else {
      current.promptIds.push(prompt.id)
      if (!currentWords.size && words.size) {
        current.text = prompt.text
        current.reply = prompt.reply
      } else if (!current.reply) {
        current.reply = prompt.reply
      }
      for (const word of words) currentWords.add(word)
    }
    previousReply = prompt.reply
  }

  return topics
}

interface TopicRailProps {
  topics: ChatTopic[]
  activeId?: string
  onSelect: (id: string) => void
}

interface TopicPreview {
  id: string
  visible: boolean
  followsMarker: boolean
}

export function TopicRail({ topics, activeId, onSelect }: TopicRailProps) {
  const [preview, setPreview] = useState<TopicPreview>()
  const markers = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const previewIndex = topics.findIndex((topic) => topic.id === preview?.id)
  const previewTopic = topics[previewIndex]
  const previewVisible = Boolean(previewTopic && preview?.visible)

  function showPreview(id: string) {
    setPreview((current) => current?.visible && current.id === id
      ? current
      : { id, visible: true, followsMarker: current?.visible === true })
  }

  function hidePreview() {
    setPreview((current) => current?.visible ? { ...current, visible: false, followsMarker: false } : current)
  }

  useLayoutEffect(() => {
    const list = markers.current
    const marker = list?.querySelector<HTMLButtonElement>('[aria-current="location"]')
    if (!list || !marker) return
    if (marker.offsetTop < list.scrollTop) list.scrollTop = marker.offsetTop
    if (marker.offsetTop + marker.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = marker.offsetTop + marker.offsetHeight - list.clientHeight
    }
  }, [activeId, topics.length])

  useLayoutEffect(() => {
    const list = markers.current
    const marker = list?.children.item(previewIndex)
    const tooltip = card.current
    const rail = list?.parentElement
    const content = rail?.parentElement
    if (!previewVisible || !list || !(marker instanceof HTMLButtonElement) || !tooltip || !rail || !content) return

    const positionPreview = () => {
      const { top } = rail.getBoundingClientRect()
      const bounds = content.getBoundingClientRect()
      const halfHeight = tooltip.offsetHeight / 2
      const center = marker.offsetTop + marker.offsetHeight / 2 - list.scrollTop
      const scale = getUiScale()
      const min = (bounds.top - top) / scale + halfHeight + 8
      const max = (bounds.bottom - top) / scale - halfHeight - 8
      tooltip.style.top = `${Math.max(min, Math.min(center, max))}px`
    }
    positionPreview()
    const observer = new ResizeObserver(positionPreview)
    observer.observe(tooltip)
    observer.observe(content)
    list.addEventListener('scroll', positionPreview, { passive: true })
    return () => {
      observer.disconnect()
      list.removeEventListener('scroll', positionPreview)
    }
  }, [previewIndex, previewVisible, topics.length])

  if (!topics.length) return null

  return (
    <nav
      className="chats-topic-rail"
      aria-label="Jump to a topic"
      onPointerLeave={hidePreview}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) hidePreview()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && previewVisible) {
          event.preventDefault()
          hidePreview()
        }
      }}
    >
      <div className="chats-topic-markers" ref={markers}>
        {topics.map((topic, index) => (
          <button
            key={topic.id}
            type="button"
            className="chats-topic-marker"
            aria-label={topic.text}
            aria-current={topic.id === activeId ? 'location' : undefined}
            data-distance={previewVisible ? Math.abs(index - previewIndex) : undefined}
            onFocus={(event) => {
              if (event.currentTarget.matches(':focus-visible')) showPreview(topic.id)
            }}
            onPointerEnter={() => showPreview(topic.id)}
            onClick={() => onSelect(topic.id)}
          />
        ))}
      </div>
      <div
        ref={card}
        className="chats-topic-preview"
        data-visible={previewVisible}
        data-following={preview?.followsMarker}
        aria-hidden="true"
      >
        {previewTopic ? <strong>{previewTopic.text}</strong> : null}
        {previewTopic?.reply ? <p>{previewTopic.reply.length > 280 ? `${previewTopic.reply.slice(0, 280).trimEnd()}…` : previewTopic.reply}</p> : null}
      </div>
    </nav>
  )
}
