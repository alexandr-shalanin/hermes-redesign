import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '../src/styles/index.css'
import { AgentAvatar } from '../src/app/AgentAvatar'
import { AgentPortrait } from '../src/app/AgentPortrait'
import { AgentColorPicker } from '../src/app/AgentColorPicker'
import { ArrowUpRight, RotateCcw } from 'lucide-react'
import { AGENT_SHAPES, defaultMascot } from '../src/app/agentLook'
import { AGENTS } from '../src/app/data'

type Shape = (typeof AGENT_SHAPES)[number]
const examples: Record<Shape, [name: string, color: string]> = {
  cercle: ['Шар', '#4384ff'],
  galet: ['Камешек', '#efae47'],
  squircle: ['Квадрат', '#fc2c3e'],
  capsule: ['Капсула', '#b184ff'],
  triangle: ['Треугольник', '#fb783e'],
  hexagone: ['Шестиугольник', '#34bfa0'],
  nuage: ['Облако', '#e152b0'],
  goutte: ['Капля', '#15c372'],
  coussin: ['Подушка', '#4384ff'],
  coeur: ['Сердце', '#ff6979'],
  etoile5: ['Звезда', '#ffb054'],
  fleur5: ['Цветок', '#e152b0'],
  etoile4: ['Четырёхконечная звезда', '#8b5cf6'],
  octopus: ['Осьминог', '#ff7997'],
  fish: ['Рыбка', '#35c7c1'],
  cube: ['Куб', '#6398ff'],
  hydrant: ['Гидрант', '#ff4b49'],
  cat: ['Кот', '#ffbc53'],
}
const base = defaultMascot()

function MotionPreview() {
  const [selected, choose] = useState<Shape>('hydrant')
  const [palette, setPalette] = useState<Partial<Record<Shape, string>>>({})
  const [working, setWorking] = useState(true)
  const [start, setStart] = useState(() => performance.now())
  const activity = working ? { status: 'searching' as const, startedAt: start } : undefined
  const getLook = (shape: Shape) => ({ ...base, shape, color: palette[shape] ?? examples[shape][1] })
  const look = getLook(selected)
  const agent = { ...AGENTS[0], mascot: look }
  const paint = (color: string) => setPalette(prev => ({ ...prev, [selected]: color }))
  const status = working ? 'Ищу в интернете' : 'Готов к работе'
  return (
    <main>
      <header><h1>Hermes · Агенты</h1><a href="/">Открыть Hermes <ArrowUpRight size={16} /></a></header>
      <div className="hero">
        <div className="stage">
          <AgentPortrait look={look} motion={working ? 'work' : 'idle'} startedAt={activity?.startedAt}
            size={160} followZone={working ? undefined : '#preview'} />
        </div>
        <div className="modes" role="group" aria-label="Движение">
          <button aria-pressed={working} onClick={() => {setStart(performance.now()); setWorking(true)}}>В работе</button>
          <button aria-pressed={!working} onClick={() => setWorking(false)}>За курсором</button>
        </div>
      </div>
      <div className="pair">
        <section>
          <h2>Сайдбар</h2>
          <div className="slot">
            <div className="agent-item is-selected">
              <AgentAvatar agent={agent} activity={activity} size={40} followCursor="row" />
              <div className="agent-item-main">
                <span className="agent-name">Hermes</span>
                <span className={working ? "agent-line is-status is-live" : "agent-line"}>
                  <span className="agent-line-text">{status}</span>
                </span>
              </div>
            </div>
          </div>
        </section>
        <section>
          <h2>Чат</h2>
          <div className="slot">
            <div className="agent-status-line">
              <AgentAvatar agent={agent} activity={activity} size={32} />
              <span className={working ? "agent-task-label" : ""}>{status}</span>
            </div>
          </div>
        </section>
      </div>
      <div className="studio">
        <section>
          <h2>Форма <span>{examples[selected][0]}</span></h2>
          <div className="shapes" role="group" aria-label="Форма агента">
            {AGENT_SHAPES.map(shape => (
              <button key={shape} className={selected === shape ? 'agent-shape is-selected' : 'agent-shape'}
                aria-pressed={selected === shape} aria-label={examples[shape][0]} title={examples[shape][0]}
                onClick={() => choose(shape)}>
                <AgentPortrait look={getLook(shape)} size={54} thumbnail />
              </button>
            ))}
          </div>
        </section>
        <section>
          <h2>Цвет <button onClick={() => paint(examples[selected][1])}><RotateCcw size={13} />Сбросить</button></h2>
          <AgentColorPicker key={selected} color={look.color} onChange={paint} />
        </section>
      </div>
    </main>
  )
}

createRoot(document.getElementById('preview')!).render(<MotionPreview />)
