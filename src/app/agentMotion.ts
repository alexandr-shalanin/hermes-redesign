import { clamp, lerp } from '../mascot/engine/math'

// Angles in degrees (positive pitch looks down). Distances are in head radii.
export interface AgentPose {
  yaw: number
  pitch: number
  roll: number
  x: number
  y: number
  width: number
  height: number
  eyeWidth: number
  eyeHeight: number
  asymmetry: number
}

export type PortraitMotion = 'idle' | 'work' | 'chat' | 'done' | 'error' | 'offline'

const front: AgentPose = {
  yaw: 0, pitch: 0, roll: 0, x: 0, y: 0,
  width: 1, height: 1, eyeWidth: 0.26, eyeHeight: 0.55, asymmetry: 0,
}

export const restPose: AgentPose = { ...front, yaw: 30, pitch: -26, roll: -14 }

export function pointerPose(dx: number, dy: number): AgentPose {
  // Measure from the icon in units of its box, even on a very wide row.
  const x = Math.tanh(dx * 2.45)
  const y = Math.tanh(dy * 2.65)
  return {
    ...front,
    yaw: 31 * x,
    pitch: 21 * y,
    roll: -4 * x * y,
    x: 0.068 * x,
    y: 0.056 * y,
  }
}

function turn(from: number, to: number, t: number) {
  return from + ((to - from + 540) % 360 - 180) * t
}

export function mixPose(a: AgentPose, b: AgentPose, t: number): AgentPose {
  return {
    yaw: turn(a.yaw, b.yaw, t),
    pitch: turn(a.pitch, b.pitch, t),
    roll: turn(a.roll, b.roll, t),
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    width: lerp(a.width, b.width, t),
    height: lerp(a.height, b.height, t),
    eyeWidth: lerp(a.eyeWidth, b.eyeWidth, t),
    eyeHeight: lerp(a.eyeHeight, b.eyeHeight, t),
    asymmetry: lerp(a.asymmetry, b.asymmetry, t),
  }
}

const wide = { ...front, eyeWidth: 0.42, eyeHeight: 0.83 }
const dots = { ...front, eyeWidth: 0.4, eyeHeight: 0.41, asymmetry: 0.14 }
const leanLeft = { ...wide, x: -0.17, y: -0.04, yaw: -9, pitch: -5, roll: 9, width: 1.05, height: 1.05 }
const leanRight = { ...front, yaw: 13, pitch: -12, roll: -26, width: 0.97, height: 1.1 }
const curious = { ...dots, x: -0.09, yaw: -10, pitch: -5, roll: 35, width: 0.74, height: 0.74 }

type Keyframe = [seconds: number, pose: AgentPose]

// The sidebar takes a full turn around each axis. Intermediate angles keep
// the direction unambiguous when sampling across the back of the head.
const work: Keyframe[] = [
  [0, curious],
  [0.32, curious],
  [0.58, { ...curious, roll: 25, width: 0.8, height: 0.8 }],
  [0.85, { ...dots, asymmetry: -0.14, roll: -13, width: 0.9, height: 0.9 }],
  [1.25, { ...dots, asymmetry: -0.14, x: 0.08, yaw: 8, pitch: -5, roll: -22, width: 0.94, height: 0.94 }],
  [1.65, { ...wide, x: 0.1, yaw: 9, pitch: -5, roll: -23, width: 1.06, height: 1.06 }],
  [2.18, { ...wide, x: 0.1, yaw: 12, pitch: -5, roll: -23, width: 1.04, height: 1.06 }],
  [2.44, { ...wide, x: 0.08, yaw: -10, roll: -20, width: 1.05, height: 1.05 }],
  [2.51, { ...wide, yaw: -90, roll: -17 }],
  [2.57, { ...wide, yaw: -180, roll: -10 }],
  [2.65, { ...front, yaw: 90, roll: -4 }],
  [2.73, { ...front, yaw: 32 }],
  [2.88, { ...front, yaw: 10 }],
  [3.25, front],
  [3.56, front],
  [3.87, wide],
  [4.57, wide],
  [5.02, leanLeft],
  [5.08, leanLeft],
  [5.18, { ...leanLeft, eyeHeight: 0.14 }],
  [5.34, leanLeft],
  [5.6, { ...leanLeft, pitch: -10 }],
  [6.16, { ...wide, x: 0.04, y: -0.06, yaw: 6, pitch: -8, roll: -5, width: 1.05, height: 1.04 }],
  [6.54, { ...wide, x: 0.06, y: -0.06, yaw: 8, pitch: -8, roll: -5, width: 1.08, height: 1.04 }],
  [7.03, { ...wide, y: -0.06, pitch: -13 }],
  [7.43, { ...wide, y: 0.24, pitch: 7 }],
  [7.61, { ...wide, y: 0.24, pitch: 7 }],
  [7.78, { ...wide, y: 0.24, pitch: -15 }],
  [7.87, { ...wide, y: 0.17, pitch: -90 }],
  [7.9, { ...wide, y: 0.11, pitch: -180 }],
  [7.96, { ...wide, y: 0.06, pitch: 90 }],
  [8.04, { ...wide, y: 0.04, pitch: 20 }],
  [8.34, wide],
  [8.78, wide],
  [9.02, front],
  [9.35, leanRight],
  [9.89, leanRight],
  [10.18, { ...leanRight, x: -0.05, roll: -22 }],
  [10.52, { ...front, x: -0.18, yaw: -10, roll: 2 }],
  [10.99, { ...front, x: -0.18, yaw: -10, roll: 2 }],
  [11.4, { ...front, x: -0.19, y: -0.07, yaw: -10, pitch: -12, roll: -26, eyeWidth: 0.3, eyeHeight: 0.43 }],
  [11.64, { ...front, x: -0.19, y: -0.07, yaw: -6, pitch: -13, roll: -24, eyeWidth: 0.35, eyeHeight: 0.63 }],
  [12.13, { ...wide, pitch: -13, roll: -5 }],
  [12.36, { ...wide, pitch: -13, roll: -5 }],
  [12.87, curious],
]

// Smaller movements beside the streaming text. The last dip leads back
// into the first frame so even short replies start with a visible lift.
const dip = { ...wide, pitch: 21, height: 0.88, eyeHeight: 0.68 }
const glance = { ...dots, x: -0.26, yaw: -10, pitch: -4, roll: 3 }
const chat: Keyframe[] = [
  [0, dip],
  [0.26, wide],
  [0.65, { ...wide, pitch: -3 }],
  [1.36, wide],
  [1.75, { ...front, x: 0.04, yaw: 5 }],
  [2.13, { ...front, x: 0.06, yaw: 7, roll: 2 }],
  [2.32, { ...dots, x: 0.04, yaw: 4, roll: 2, asymmetry: -0.12 }],
  [2.72, glance],
  [3.1, glance],
  [3.58, front],
  [3.87, front],
  [4.14, dip],
]

function sample(track: Keyframe[], seconds: number) {
  const time = seconds % track[track.length - 1][0]
  const index = track.findIndex(([at]) => at > time)
  const [start, a] = track[index - 1]
  const [end, b] = track[index]
  const t = clamp((time - start) / (end - start))
  // Preserve angular speed through the fast turns.
  return mixPose(a, b, end - start < 0.1 ? t : t * t * (3 - 2 * t))
}

export function motionPose(motion: PortraitMotion, seconds: number): AgentPose {
  switch (motion) {
    case 'work': return sample(work, seconds)
    case 'chat': return sample(chat, seconds)
    case 'done': return { ...front, roll: -9, pitch: -7, eyeHeight: 0.18, eyeWidth: 0.32 }
    case 'error': return { ...front, roll: 10, eyeHeight: 0.62, asymmetry: 0.2 }
    case 'offline': return { ...front, pitch: 14, eyeHeight: 0.09, eyeWidth: 0.32 }
    case 'idle': return restPose
  }
}
