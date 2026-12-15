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
  eyeTilt: number
  wave: number
}

export type PortraitMotion = 'idle' | 'work' | 'done' | 'error' | 'offline'

const front: AgentPose = {
  yaw: 0, pitch: 0, roll: 0, x: 0, y: 0,
  width: 1, height: 1, eyeWidth: 0.26, eyeHeight: 0.55, asymmetry: 0, eyeTilt: 0, wave: 0,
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
    eyeTilt: lerp(a.eyeTilt, b.eyeTilt, t),
    wave: lerp(a.wave, b.wave, t),
  }
}

const wide = { ...front, pitch: 5, eyeWidth: 0.41, eyeHeight: 0.81 }
const dip = { ...wide, pitch: 21, height: 0.88, eyeHeight: 0.68 }
const dots = { ...front, eyeWidth: 0.4, eyeHeight: 0.42 }
const glance = { ...dots, x: -0.26, yaw: -23, pitch: -2, roll: 2, asymmetry: 0.13 }
const lookingLeft = { ...front, yaw: -26, pitch: 8, eyeWidth: 0.49, eyeHeight: 0.47 }
const lookingUp = { ...lookingLeft, yaw: -20, pitch: -20, roll: -2 }
const farRight = { ...lookingLeft, x: 0.18, yaw: 18, pitch: -32, roll: -11 }
const downLeft = { ...lookingLeft, pitch: 10, roll: 10 }
const downRight = { ...lookingLeft, yaw: 27, pitch: 10, roll: -13 }
const squint = { ...front, yaw: -12, pitch: 6, eyeWidth: 0.35, eyeHeight: 0.58, eyeTilt: 32 }

// The face travels along a low arc as the whole head rocks from side to side.
// Derive pitch from roll so the eyes pass lowest at the middle of each swing.
function swing(roll: number): AgentPose {
  const angle = roll * Math.PI / 180
  return {
    ...wide,
    roll,
    yaw: -roll * 0.5,
    pitch: 29 * Math.cos(angle),
    x: -0.19 * Math.sin(angle),
    y: 0.03,
    eyeHeight: 0.78,
  }
}

type Keyframe = [seconds: number, pose: AgentPose, swingFromPrevious?: boolean]

// One continuous performance for both the sidebar and the reply indicator.
// The initial lift also makes short requests visibly active.
const work: Keyframe[] = [
  [0, dip],
  [0.26, wide],
  [0.55, { ...wide, pitch: 2 }],
  [1.28, wide],
  [1.87, { ...front, x: 0.04, yaw: 20, pitch: 3, roll: 2 }],
  [2.12, { ...front, x: 0.05, yaw: 22, pitch: 3, roll: 4 }],
  [2.24, { ...dots, x: 0.04, yaw: 16, pitch: 3, roll: 2, asymmetry: -0.12 }],
  [2.6, glance],
  [3.02, glance],
  [3.48, { ...front, pitch: 6 }],
  [3.75, { ...front, pitch: 6 }],

  // Round the eyes, dip left, then look up and scan across the room.
  [3.86, squint],
  [4.1, lookingLeft],
  [4.64, { ...lookingLeft, yaw: -16, pitch: 33, roll: -18 }],
  [5.45, lookingUp],
  [5.76, lookingUp],
  [6.36, farRight],
  [6.45, farRight],
  [6.84, downLeft],
  [7.03, downLeft],
  [8.36, downRight],
  [8.48, downRight],
  [9.07, lookingLeft],
  [9.2, lookingLeft],
  [9.29, { ...squint, yaw: -25, pitch: 12, roll: 9 }],

  // Two long sweeps with a quick recoil between them.
  [9.46, swing(36)],
  [9.75, swing(36)],
  [10.96, swing(-48), true],
  [11.29, swing(36), true],
  [11.4, swing(36)],
  [12.67, swing(-48), true],
  [13.18, dip],
]

function sample(seconds: number) {
  // Enter once from the resting angle. Subsequent loops meet at the dip.
  const entry = 0.18
  if (seconds < entry) return mixPose(restPose, dip, 1 - (1 - seconds / entry) ** 3)
  const duration = work[work.length - 1][0]
  const time = (seconds - entry) % duration
  const index = work.findIndex(([at]) => at > time)
  const [start, a] = work[index - 1]
  const [end, b, swinging] = work[index]
  const t = clamp((time - start) / (end - start))
  const eased = t * t * (3 - 2 * t)
  const pose = swinging ? swing(lerp(a.roll, b.roll, eased)) : mixPose(a, b, eased)
  return { ...pose, wave: Math.sin(2 * Math.PI * 10 * time / duration) }
}

export function motionPose(motion: PortraitMotion, seconds: number): AgentPose {
  switch (motion) {
    case 'work': return sample(seconds)
    case 'done': return { ...front, roll: -9, pitch: -7, eyeHeight: 0.18, eyeWidth: 0.32 }
    case 'error': return { ...front, roll: 10, eyeHeight: 0.62, asymmetry: 0.2 }
    case 'offline': return { ...front, pitch: 14, eyeHeight: 0.09, eyeWidth: 0.32 }
    case 'idle': return restPose
  }
}
