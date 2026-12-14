import type { BotFrame, Point } from '../mascot/engine/bot-types'
import { DEFAULT_EYE_GEOMETRY } from '../mascot/engine/eye-geometry'
import { eyeShapePath } from '../mascot/engine/eye-shape'
import { clamp, lerp, r2, TAU } from '../mascot/engine/math'
import { hullOfCircles, polyPath, profileFromPolygon, regularPolygonProfile } from '../mascot/engine/shape'
import { SHAPES } from '../mascot/engine/skins'
import type { MascotLook } from '../mascot/mascot-types'
import type { AgentPose } from './agentMotion'

const rad = Math.PI / 180
const square = regularPolygonProfile(4, Math.SQRT2 * 0.8 + 0.2, 0.2, 45)
const drop = profileFromPolygon(hullOfCircles(0, 0.18, 1, 0, -0.88, 0.3), 0, 0)
const faceScale: Partial<Record<MascotLook['shape'], number>> = {
  capsule: 0.72, triangle: 0.77, coeur: 0.84, nuage: 0.84,
  ovale: 0.89, oeuf: 0.87, etoile5: 0.85, fleur5: 0.88, galet: 0.93, hexagone: 0.94,
}

interface AgentModel {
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
    rim: profile.map((radius, i) => {
      const theta = TAU * i / profile.length
      return { x: radius * Math.cos(theta), y: radius * Math.sin(theta) }
    }),
    radius: id === 'squircle' ? 87 : 93,
    depth: id === 'goutte' ? 0.96 : 0.88,
    box: id === 'squircle' ? 1 : 0,
    fit: faceScale[id] ?? 1,
    eyeLine: id === 'coeur' ? -0.05 : id === 'triangle' ? 0.21 : 0.13,
  })
}

export function agentModel(shape: MascotLook['shape']) {
  return models.get(shape) ?? models.get('cercle')!
}

export function mixModel(a: AgentModel, b: AgentModel, t: number): AgentModel {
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
  const { radius, box, fit, eyeLine } = model
  const yaw = pose.yaw * rad
  const pitch = pose.pitch * rad
  const roll = pose.roll * rad
  const cy = Math.cos(yaw), sy = Math.sin(yaw)
  const cp = Math.cos(pitch), sp = Math.sin(pitch)
  const cr = Math.cos(roll), sr = Math.sin(roll)

  // Orthographic projection of the head's right, down and forward axes.
  // Compress the soft body as it tumbles through a profile view.
  const depth = lerp(model.depth - 0.35 * sy ** 4 - 0.49 * sp ** 4, 0.54 - 0.15 * sp ** 2, box)
  const right = { x: cy * cr - sy * sp * sr, y: cp * sr }
  const down = { x: -cy * sr - sy * sp * cr, y: cp * cr }
  const forward = { x: sy * cp, y: sp }
  const center = { x: pose.x * radius, y: pose.y * radius }
  const scaleX = radius * pose.width
  const scaleY = radius * pose.height
  const ring = model.rim.map(({ x, y }) => ({
    x: scaleX * (right.x * x + down.x * y),
    y: scaleY * (right.y * x + down.y * y),
  }))
  const pole = { x: scaleX * forward.x * depth, y: scaleY * forward.y * depth }
  const bodyPath = outline(ring, pole, center, cy * cp, box)
  const frame: BotFrame = {
    bodyPath, bodyAlpha: 1, eyes: [], dots: [], dotsBehind: false,
    arcs: [], notif: null, notch: null,
  }

  // The face is attached to the same curved surface. Project each eye in
  // its local tangent plane, including foreshortening at the far cheek.
  const faceDepth = lerp(depth * 0.94, 0.86 - 0.36 * sy ** 2 - 0.47 * sp ** 2, box) * fit
  const y = eyeLine * fit + geometry.offsetY
  for (const side of [-1, 1]) {
    const x = side * 0.27 * fit * geometry.spacing
    const z = Math.sqrt(Math.max(0.01, 1 - x * x - y * y))
    const facing = cy * cp * z - faceDepth * (sy * (cr * x - sr * y) + cy * sp * (sr * x + cr * y))
    if (facing <= 0) continue
    const scale = radius * fit * geometry.size * (1 - side * pose.asymmetry)
    const w = pose.eyeWidth * scale * geometry.width / DEFAULT_EYE_GEOMETRY.width
    const h = pose.eyeHeight * scale * geometry.height / DEFAULT_EYE_GEOMETRY.height
    const matrix = [
      pose.width * (right.x - forward.x * faceDepth * x / z),
      pose.height * (right.y - forward.y * faceDepth * x / z),
      pose.width * (down.x - forward.x * faceDepth * y / z),
      pose.height * (down.y - forward.y * faceDepth * y / z),
      center.x + scaleX * (right.x * x + down.x * y + forward.x * faceDepth * z),
      center.y + scaleY * (right.y * x + down.y * y + forward.y * faceDepth * z),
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
