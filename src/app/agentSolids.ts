import type { BotFrame, Point, ShapeId } from '../mascot/engine/bot-types'
import { r2, TAU } from '../mascot/engine/math'
import { closedPath, polyPath } from '../mascot/engine/shape'

type Vec3 = [x: number, y: number, z: number]
type Project = (x: number, y: number, z: number) => Point
type Solid = Pick<BotFrame, 'bodyPath' | 'facets'>

// Keep overlapping pieces wound clockwise so the SVG nonzero fill and
// the eye clip are both a union, including under mirrored projections.
function smooth(points: Point[]) {
  const area = points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length]
    return sum + p.x * q.y - q.x * p.y
  }, 0)
  return closedPath(area < 0 ? points.reverse() : points)
}

function hull(points: Point[]) {
  const half = (sorted: Point[]) => {
    const side: Point[] = []
    for (const p of sorted) {
      while (side.length > 1) {
        const a = side[side.length - 2], b = side[side.length - 1]
        if ((b.x - a.x) * (p.y - a.y) > (b.y - a.y) * (p.x - a.x)) break
        side.pop()
      }
      side.push(p)
    }
    return side.slice(0, -1)
  }
  points.sort((a, b) => a.x - b.x || a.y - b.y)
  return half(points).concat(half(points.reverse()))
}

function rounded(points: Point[], inset: number) {
  const at = (p: Point, q: Point) => {
    const t = Math.min(0.5, inset / (Math.hypot(p.x - q.x, p.y - q.y) || 1))
    return `${r2(p.x + (q.x - p.x) * t)} ${r2(p.y + (q.y - p.y) * t)}`
  }
  return points.map((p, i) => {
    const a = points[(i + points.length - 1) % points.length]
    const b = points[(i + 1) % points.length]
    return `${i ? 'L' : 'M'}${at(p, a)}Q${r2(p.x)} ${r2(p.y)} ${at(p, b)}`
  }).join('') + 'Z'
}

// The projected ellipsoid is an ellipse. Recover its principal radii and
// rotation from the three projected semi-axes, without polygonal edges.
function ellipse(c: Point, axes: Point[]) {
  let xx = 0, yy = 0, xy = 0
  for (const p of axes) {
    const x = p.x - c.x, y = p.y - c.y
    xx += x * x
    yy += y * y
    xy += x * y
  }
  const delta = Math.hypot(xx - yy, 2 * xy)
  const a = Math.sqrt((xx + yy + delta) / 2)
  const b = Math.sqrt(Math.max(0, (xx + yy - delta) / 2))
  const angle = Math.atan2(2 * xy, xx - yy) / 2
  const dx = a * Math.cos(angle), dy = a * Math.sin(angle)
  const arc = `A${r2(a)} ${r2(b)} ${r2(angle * 360 / TAU)} 0 1 `
  const start = `${r2(c.x + dx)} ${r2(c.y + dy)}`
  return `M${start}${arc}${r2(c.x - dx)} ${r2(c.y - dy)}${arc}${start}Z`
}

function cube(point: Project): Solid {
  const face = (z: number) => [
    point(-1, -1, z), point(1, -1, z), point(1, 1, z), point(-1, 1, z),
  ]
  const front = face(1), back = face(-1)
  const facets = []
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    const a = front[i], b = front[j], c = back[j]
    // Cull the two sides facing away from the viewer.
    if ((b.x - a.x) * (c.y - a.y) >= (b.y - a.y) * (c.x - a.x)) continue
    facets.push({ d: polyPath([a, b, c, back[i]]), shade: [0.23, -0.16, -0.3, -0.18][i] })
  }
  return { bodyPath: rounded(hull([...front, ...back]), 10), facets }
}

// Orient a cylinder's cross-section towards the viewer. The first diameter
// spans the silhouette, the second gives the signed bow of its visible rim.
function cylinderAxis(project: Project) {
  const origin = project(0, 0, 0)
  const along = project(0, 1, 0)
  const cross = (p: Point) =>
    (p.x - origin.x) * (along.y - origin.y) - (p.y - origin.y) * (along.x - origin.x)
  const angle = Math.atan2(-cross(project(0, 0, 1)), cross(project(1, 0, 0)))
  const c = Math.cos(angle), s = Math.sin(angle)
  const at = (x: number, y: number, z = 0) => {
    const p = project(x * c + z * s, y, z * c - x * s)
    return `${r2(p.x)} ${r2(p.y)}`
  }
  const near = project(s, 0, c)
  const fromAbove = (near.x - origin.x) * (along.x - origin.x)
    + (near.y - origin.y) * (along.y - origin.y) > 0

  return (top: number, bottom: number, radius: number, bevel: number) => {
    // Trim the cap curves and meet the sides tangentially. The bevel stays
    // round even when the end of the cylinder is viewed exactly edge-on.
    const k = 1 - bevel / radius
    function edge(y: number, direction: number, depth: number) {
      const x = direction * radius
      const z = depth * (1 - k * k)
      const corner = depth * (1 - k) ** 2
      return `L${at(-x, y + direction * bevel)}`
        + `Q${at(-x, y, corner)} ${at(-x * k, y, z)}`
        + `Q${at(0, y, depth * (1 + k * k))} ${at(x * k, y, z)}`
        + `Q${at(x, y, corner)} ${at(x, y + direction * bevel)}`
    }
    const outline = (a: number, b: number) =>
      `M${at(-radius, bottom - bevel)}${edge(top, 1, a)}${edge(bottom, -1, b)}Z`
    const topDepth = fromAbove ? -radius : radius
    const body = outline(topDepth, -topDepth)
    return {
      body,
      // The barrel and dome hide the rear arc of a band. At a free end
      // we also see the outside face when the axis points towards us.
      surface: (freeEnd = false) => freeEnd && !fromAbove ? body : outline(radius, radius),
    }
  }
}

function hydrant(point: Project): Solid {
  const drum = cylinderAxis(point)
  const rim = drum(-0.64, -0.41, 0.82, 0.11)
  const base = drum(0.81, 1.06, 0.78, 0.12)
  let bodyPath = drum(-0.54, 0.94, 0.62, 0.1).body + rim.body + base.body
    + drum(-1.22, -0.98, 0.19, 0.09).body
  const dome = point(0, -0.54, 0)
  bodyPath += ellipse(dome, [point(0.65, -0.54, 0), point(0, -1.1, 0), point(0, -0.54, 0.65)])
  const facets = [{ d: rim.surface(), shade: 0.12 }, { d: base.surface(true), shade: -0.1 }]
  for (const side of [-1, 1]) {
    const pipe = cylinderAxis((x, y, z) => point(side * y, 0.13 - side * x, z))
    const cap = pipe(0.82, 1.1, 0.36, 0.13)
    // Flare the socket into the barrel instead of a right-angled joint.
    const socket = (x: number, y: number) => {
      const p = point(x * side, 0.13 + y * side, 0)
      return `${r2(p.x)} ${r2(p.y)}`
    }
    bodyPath += `M${socket(0.58, -0.38)}Q${socket(0.61, -0.24)} ${socket(0.76, -0.24)}`
      + `L${socket(0.76, 0.24)}Q${socket(0.61, 0.24)} ${socket(0.58, 0.38)}Z`
    bodyPath += pipe(0.4, 0.97, 0.24, 0.09).body + cap.body
    facets.push({ d: cap.surface(true), shade: -0.13 })
  }
  return { bodyPath, facets }
}

export function agentSolid(id: ShapeId, point: Project, wave: number): Solid | undefined {
  const patch = (...vertices: Vec3[]) => smooth(vertices.map(v => point(...v)))
  function oval(x: number, y: number, rx: number, ry: number, rz: number, spin = 0) {
    const c = Math.cos(spin), s = Math.sin(spin)
    return ellipse(point(x, y, 0), [
      point(x + rx * c, y + rx * s, 0),
      point(x - ry * s, y + ry * c, 0),
      point(x, y, rz),
    ])
  }
  switch (id) {
    case 'cercle':
      return { bodyPath: oval(0, 0, 1, 1, 1) }
    case 'etoile4': {
      const ray = (angle: number) => oval(0, 0, 1.17, 0.49, 0.46, angle)
      return { bodyPath: ray(TAU / 20) + ray(TAU / 20 + TAU / 4) }
    }
    case 'cube':
      return cube(point)
    case 'hydrant':
      return hydrant(point)
    case 'cat': {
      let bodyPath = oval(0, 0.12, 1.02, 0.84, 0.85)
      for (const s of [-1, 1]) {
        bodyPath += patch(
          [0.14 * s, -0.55, 0], [0.66 * s, -1.03, -0.08],
          [0.86 * s, -1.02, -0.08], [0.95 * s, -0.44, 0],
          [0.89 * s, 0.05, 0], [0.37 * s, -0.04, 0],
        )
      }
      return { bodyPath }
    }
    case 'fish': {
      // The tail flexes in depth. Its two tips trail the head together.
      const z = wave * 0.28
      const tail = patch(
        [-0.38, 0, 0], [-1.12, -0.57, z], [-1.27, -0.43, z],
        [-1.17, 0, z], [-1.27, 0.43, z], [-1.12, 0.57, z],
      )
      const fin = patch([-0.42, -0.53, 0], [-0.55, -0.98, 0], [-0.06, -0.89, 0], [0.35, -0.57, 0])
      return { bodyPath: oval(0.2, 0, 1, 0.77, 0.73) + tail + fin }
    }
    case 'octopus': {
      let bodyPath = oval(0, -0.28, 0.86, 0.86, 0.82)
      // Four pairs at different depths, with the outer arms curling upward.
      for (const s of [-1, 1]) {
        const curl = wave * 0.09 * s
        bodyPath += patch(
          [0.43 * s, 0.04, 0], [0.75 * s, -0.05, 0], [0.92 * s, 0.26, 0],
          [1.19 * s, 0.14 + curl, 0], [1.22 * s, 0.44 + curl, 0],
          [0.98 * s, 0.62, 0], [0.54 * s, 0.41, 0],
        )
        for (const [x, y, z] of [[0.42, 0.62, -0.33], [0.69, 0.94, 0.04], [0.23, 1.1, 0.32]]) {
          const end = y + curl * (x > 0.4 ? 1 : -1)
          bodyPath += patch(
            [(x - 0.32) * s, 0.12, z], [(x + 0.04) * s, 0.08, z],
            [(x + 0.18) * s, end - 0.19, z], [x * s, end, z],
            [(x - 0.19) * s, end - 0.14, z],
          )
        }
      }
      return { bodyPath }
    }
  }
}
