import type { BotFrame, Point, ShapeId } from '../mascot/engine/bot-types'
import { DEFAULT_EYE_GEOMETRY } from '../mascot/engine/eye-geometry'
import { eyeShapePath } from '../mascot/engine/eye-shape'
import { clamp, lerp, r2, TAU } from '../mascot/engine/math'
import { hullOfCircles, polyPath, profileFromPolygon, regularPolygonProfile } from '../mascot/engine/shape'
import { SHAPES } from '../mascot/engine/skins'
import type { MascotLook } from '../mascot/mascot-types'
import type { AgentPose } from './agentMotion'
import { agentSolid } from './agentSolids'

const rad = Math.PI / 180
const square = regularPolygonProfile(4, Math.SQRT2 * 0.8 + 0.2, 0.2, 45)
const drop = profileFromPolygon(hullOfCircles(0, 0.18, 1, 0, -0.88, 0.3), 0, 0)
const faceScale: Partial<Record<MascotLook['shape'], number>> = {
  capsule: 0.72, triangle: 0.77, coeur: 0.84, nuage: 0.84,
  ovale: 0.89, oeuf: 0.87, etoile5: 0.85, fleur5: 0.88, galet: 0.93, hexagone: 0.94,
  etoile4: 0.78, octopus: 0.84, fish: 0.79, hydrant: 0.74, cat: 0.9, cube: 1.13,
}
const radiiById: Partial<Record<ShapeId, number>> = {
  squircle: 87, cube: 63, fish: 78, hydrant: 82, octopus: 82,
}
const eyeLines: Partial<Record<ShapeId, number>> = {
  coeur: -0.05, triangle: 0.21, etoile4: 0, octopus: -0.16, fish: 0.02, cube: 0, cat: 0.17, hydrant: 0.21,
}
const faceDepths: Partial<Record<ShapeId, number>> = {
  cercle: 0.88, etoile4: 0.5, octopus: 0.79, cat: 0.77, hydrant: 0.72, fish: 0.74,
}

const composite = new Set<ShapeId>(['octopus', 'cat', 'hydrant', 'fish', 'cube', 'etoile4'])

interface AgentModel {
  id?: ShapeId
  rim: Point[]
  radius: number
  depth: number
  box: number
  fit: number
  eyeLine: number
}

// Use the same angular samples on every model so corresponding points can
// move together when the agent's silhouette changes in the editor.
const models = new Map<string, AgentModel>()
for (const { id, radii } of SHAPES) {
  const profile = id === 'goutte' ? drop : id === 'squircle' ? square : radii
  models.set(id, {
    id,
    rim: profile.map((radius, i) => {
      const theta = TAU * i / profile.length
      return { x: radius * Math.cos(theta), y: radius * Math.sin(theta) }
    }),
    radius: radiiById[id] ?? 93,
    depth: id === 'goutte' ? 0.96 : 0.88,
    box: id === 'squircle' ? 1 : 0,
    fit: faceScale[id] ?? 1,
    eyeLine: eyeLines[id] ?? 0.13,
  })
}

export function agentModel(shape: MascotLook['shape']) {
  return models.get(shape) ?? models.get('cercle')!
}

export function mixModel(a: AgentModel, b: AgentModel, t: number): AgentModel {
  // Multi-part solids have no single radial outline. Switch them at the
  // smallest point of a quick contraction, then spring back to full size.
  if ((a.id && composite.has(a.id)) || (b.id && composite.has(b.id))) {
    const model = t < 0.56 ? a : b
    const scale = t < 0.56 ? 1 - (t / 0.56) ** 3 : (t - 0.56) / 0.44
    return { ...model, radius: model.radius * Math.max(0.01, scale) }
  }
  return {
    rim: a.rim.map((p, i) => ({
      x: lerp(p.x, b.rim[i].x, t),
      y: lerp(p.y, b.rim[i].y, t),
    })),
    radius: lerp(a.radius, b.radius, t),
    depth: lerp(a.depth, b.depth, t),
    box: lerp(a.box, b.box, t),
    fit: lerp(a.fit, b.fit, t),
    eyeLine: lerp(a.eyeLine, b.eyeLine, t),
  }
}

// Project the solid between its rim and the front/back poles. The visible
// edge is where the meridian and ring have parallel screen tangents.
function outline(ring: Point[], pole: Point, center: Point, facing: number, box: number) {
  // Superellipse with exponent 2 for a sphere and 6 for a rounded box.
  const power = lerp(1, 1 / 3, box)
  const tangentPower = 1 / (2 - power)
  const angles = ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length]
    const a = Math.abs(p.x * q.y - p.y * q.x)
    const b = (pole.x * (q.y - p.y) - pole.y * (q.x - p.x)) * Math.sign(facing)
    return box
      ? Math.atan2(Math.sign(b) * Math.abs(b) ** tangentPower, a ** tangentPower)
      : Math.atan2(b, a)
  })
  const edge: Point[] = []
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]
    const start = angles[(i + ring.length - 1) % ring.length]
    const arc = angles[i] - start
    // At profile the two tangencies can be half a meridian apart. Include
    // the intervening arc, otherwise a turn would collapse to a line.
    const steps = Math.ceil(Math.abs(arc) * 7)
    for (let j = 0; j <= steps; j++) {
      const t = steps ? start + arc * j / steps : start
      const cos = Math.max(0, Math.cos(t)) ** power
      const sin = Math.sign(t) * Math.abs(Math.sin(t)) ** power
      edge.push({
        x: center.x + p.x * cos + pole.x * sin,
        y: center.y + p.y * cos + pole.y * sin,
      })
    }
  }
  return polyPath(edge)
}

export function projectAgent(look: MascotLook, pose: AgentPose, model = agentModel(look.shape)): BotFrame {
  const { eyes, eyeGeometry: geometry = DEFAULT_EYE_GEOMETRY } = look
  const { id, radius, box, fit, eyeLine } = model
  const isCube = id === 'cube'
  const yaw = (isCube ? 12 + pose.yaw * 0.73 : id === 'hydrant' ? pose.yaw * 0.72 : pose.yaw) * rad
  const pitch = (isCube ? -10 + pose.pitch * 0.68 : id === 'hydrant' ? pose.pitch * 0.58 : pose.pitch) * rad
  const roll = (isCube ? pose.roll * 0.68 : pose.roll) * rad
  const cy = Math.cos(yaw), sy = Math.sin(yaw)
  const cp = Math.cos(pitch), sp = Math.sin(pitch)
  const cr = Math.cos(roll), sr = Math.sin(roll)

  // Orthographic projection of the head's right, down and forward axes.
  // Compress the soft body as it tumbles through a profile view.
  const depth = lerp(model.depth - 0.35 * sy ** 4 - 0.49 * sp ** 4, 0.54 - 0.15 * sp ** 2, box)
  const right = { x: cy * cr - sy * sp * sr, y: cp * sr }
  const down = { x: -cy * sr - sy * sp * cr, y: cp * cr }
  const forward = { x: sy * cp, y: sp }
  const center = { x: pose.x * radius * (id && composite.has(id) ? 0.45 : 1), y: pose.y * radius }
  const scaleX = radius * pose.width
  const scaleY = radius * (id === 'cercle' || isCube ? 1 : pose.height)
  const point = (x: number, y: number, z: number) => ({
    x: center.x + scaleX * (right.x * x + down.x * y + forward.x * z),
    y: center.y + scaleY * (right.y * x + down.y * y + forward.y * z),
  })
  const solid = id && agentSolid(id, point, pose.wave)
  const bodyPath = solid?.bodyPath ?? outline(
    model.rim.map(({ x, y }) => ({
      x: scaleX * (right.x * x + down.x * y),
      y: scaleY * (right.y * x + down.y * y),
    })),
    { x: scaleX * forward.x * depth, y: scaleY * forward.y * depth }, center, cy * cp, box,
  )
  const frame: BotFrame = {
    bodyPath, facets: solid?.facets, bodyAlpha: 1, eyes: [], dots: [], dotsBehind: false,
    arcs: [], notif: null, notch: null,
  }

  // The face is attached to the same curved surface. Project each eye in
  // its local tangent plane, including foreshortening at the far cheek.
  const faceDepth = ((id && faceDepths[id]) ?? lerp(depth * 0.94, 0.86 - 0.36 * sy ** 2 - 0.47 * sp ** 2, box)) * fit
  const y = eyeLine * fit + geometry.offsetY
  if (look.accessory) {
    const headwear = look.accessory === 'hat' || look.accessory === 'crown'
    const anchor = headwear
      ? point(0, id === 'cat' ? -0.68 : -0.82, 0.14)
      : point(id === 'fish' ? 0.35 : 0, y, isCube ? 1 : faceDepth * 0.96)
    const width = headwear ? 1 : (id === 'etoile4' ? 0.31 : 0.27) * fit * geometry.spacing / 0.27
    const basis = headwear
      ? [cr, sr, -sr, cr]
      : [right.x, right.y, down.x, down.y]
    const transform = [...basis.map(n => n * radius * width / 100), anchor.x, anchor.y]
    frame.accessory = {
      kind: look.accessory,
      transform: 'matrix(' + transform.map(r2).join(' ') + ')',
      opacity: headwear ? 1 : clamp(cy * cp / 0.25),
    }
  }
  for (const side of [-1, 1]) {
    const x = side * (id === 'etoile4' ? 0.31 : 0.27) * fit * geometry.spacing
    const z = isCube ? 1 : Math.sqrt(Math.max(0.01, 1 - x * x - y * y))
    const curvature = isCube ? 0 : faceDepth / z
    const eye = point(x + (id === 'fish' ? 0.35 : 0), y, isCube ? 1 : faceDepth * z)
    const facing = cy * cp * z - curvature * z * (sy * (cr * x - sr * y) + cy * sp * (sr * x + cr * y))
    if (facing <= 0) continue
    const scale = radius * fit * geometry.size * (1 - side * pose.asymmetry)
    const w = pose.eyeWidth * scale * geometry.width / DEFAULT_EYE_GEOMETRY.width
    const h = pose.eyeHeight * scale * geometry.height / DEFAULT_EYE_GEOMETRY.height * (id === 'etoile4' ? 0.74 : 1)
    const matrix = [
      pose.width * (right.x - forward.x * curvature * x),
      pose.height * (right.y - forward.y * curvature * x),
      pose.width * (down.x - forward.x * curvature * y),
      pose.height * (down.y - forward.y * curvature * y),
      eye.x, eye.y,
    ]
    const tilt = pose.eyeTilt ? ` rotate(${r2(-side * pose.eyeTilt)})` : ''
    frame.eyes.push({
      d: eyeShapePath(w, h, eyes, eyes, 1),
      matrix: `matrix(${matrix.map(r2).join(' ')})${tilt}`,
      alpha: clamp(facing / 0.22),
    })
  }
  return frame
}
