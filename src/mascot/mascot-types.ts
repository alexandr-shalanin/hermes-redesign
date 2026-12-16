import type { ExpressionId, EyeGeometry, EyeStyle } from "./engine/bot-types";
import type { MascotShapeId } from "./figures";
import type { MotionId } from "./motion-types";

export type Accessory = 'glasses' | 'shades' | 'hat' | 'crown';

export interface MascotLook {
  accessory?: Accessory;
  shape: MascotShapeId;
  color: string;
  expression: ExpressionId;
  eyes: EyeStyle;
  blush: boolean;
  eyeGeometry: EyeGeometry;
}

export interface MascotStep {
  state: MotionId;
  duration: number;
}

export interface MascotPreset {
  version: 1;
  look: MascotLook;
  timeline: MascotStep[];
}
