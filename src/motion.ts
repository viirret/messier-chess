import { AnimationClip, type AnimationChannel, type Vec3 } from '../../messier-engine/src/engine/index';
import type { Role } from './chess.ts';

function channel(property: 'position' | 'scale', duration: number, pose: (t: number) => Vec3): AnimationChannel {
  const keys = Array.from({ length: 13 }, (_, i) => i / 12);
  return {
    path: '', property, interpolation: 'linear',
    times: new Float32Array(keys.map(t => t * duration)),
    values: new Float32Array(keys.flatMap(pose)),
  };
}

export function travel(from: Vec3, to: Vec3, role: Role, castleLane = 0): AnimationClip {
  const distance = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const duration = castleLane ? 0.36 : Math.min(0.35, 0.20 + distance * 0.021);
  const height = role === 'n' ? 0.58 : castleLane ? 0.22 : 0.11 + Math.min(distance, 4) * 0.029;
  return new AnimationClip('Move piece', [channel('position', duration, t => {
    const progress = t * t * (3 - 2 * t);
    const arc = Math.sin(Math.PI * t) ** 2;
    return [
      from[0] + (to[0] - from[0]) * progress,
      height * arc,
      from[2] + (to[2] - from[2]) * progress + castleLane * arc,
    ];
  })]);
}

export function removeCapture(at: Vec3): AnimationClip {
  return new AnimationClip('Lift captured piece', [
    channel('position', 0.15, t => [at[0], 0.44 * t, at[2]]),
    channel('scale', 0.15, t => {
      const size = 1 - t * t * (3 - 2 * t) * 0.985;
      return [size, size, size];
    }),
  ]);
}

export function revealPromotion(): AnimationClip {
  return new AnimationClip('Set promoted piece', [
    channel('scale', 0.17, t => {
      const size = 0.68 + 0.32 * (1 - (1 - t) ** 3);
      return [size, size, size];
    }),
  ]);
}
