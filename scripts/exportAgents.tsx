/**
 * Exports one static SVG per agent from the Maskot engine.
 *
 * These files are the "shipped" mascot avatars (used in the style guide and
 * available to other surfaces). The app still renders the engine live for
 * status animation.
 *
 * Run: npm run export:agents
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AGENTS } from '../src/app/data'
import { createMascotEngine } from '../src/mascot/mascot-catalog'
import { MascotSvg } from '../src/mascot/MascotSvg'

const outDir = resolve('public/agents')
mkdirSync(outDir, { recursive: true })

const manifest = AGENTS.map((agent) => {
  const engine = createMascotEngine(agent.mascot, 'idle')
  const frame = engine.sample(0.2, 0.2)
  const markup = renderToStaticMarkup(
    <MascotSvg
      frame={frame}
      color={agent.mascot.color}
      size={512}
      blush={agent.mascot.blush}
      portrait
      label={`${agent.name} mascot`}
    />,
  )
  const svg = `<!-- ${agent.name}, exported from Maskot (maskot.plinka.eu). MIT. -->\n${markup}\n`
  writeFileSync(resolve(outDir, `${agent.id}.svg`), svg, 'utf8')
  return {
    id: agent.id,
    name: agent.name,
    role: agent.role,
    file: `/agents/${agent.id}.svg`,
    color: agent.mascot.color,
    shape: agent.mascot.shape,
    eyes: agent.mascot.eyes,
    expression: agent.mascot.expression,
  }
})

writeFileSync(
  resolve(outDir, 'manifest.json'),
  `${JSON.stringify(
    {
      source: 'Maskot (https://maskot.plinka.eu), MIT',
      agentCount: manifest.length,
      agents: manifest,
    },
    null,
    2,
  )}\n`,
  'utf8',
)

console.log(`Exported ${manifest.length} agent mascots to public/agents`)
