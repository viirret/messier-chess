import { audio } from '../../messier-engine/src/engine/audio';
import { AudioClip } from '../../messier-engine/src/engine/audioClip';
import { SFX_DEFAULTS, type SfxParams } from '../../messier-engine/src/engine/sfx';
import type { Move } from './chess.ts';

const sampleRate = 44100;

function voice(params: Partial<SfxParams>) {
  return AudioClip.synth({ ...SFX_DEFAULTS, attack: 0.001, sustain: 0.005, ...params });
}

function mix(name: string, ...layers: [time: number, clip: AudioClip][]): AudioClip {
  const length = Math.max(...layers.map(([time, clip]) => Math.round(time * sampleRate) + clip.channels[0].length));
  const samples = new Float32Array(length);
  for (const [time, clip] of layers) {
    const offset = Math.round(time * sampleRate);
    clip.channels[0].forEach((value, i) => { samples[offset + i] += value; });
  }
  return new AudioClip(name, [samples], sampleRate);
}

const knockBody = voice({ wave: 'triangle', frequency: 228, slide: -5, decay: 0.067, lowpass: 1200, volume: 0.18 });
const knockGrain = voice({ wave: 'noise', frequency: 3100, decay: 0.019, lowpass: 3700, volume: 0.24, seed: 33 });
const knock = mix('Wooden piece', [0, knockBody], [0, knockGrain]);
const capture = mix('Capture', [0, knockGrain], [0.014, voice({ wave: 'triangle', frequency: 153, slide: -4,
  decay: 0.087, lowpass: 990, volume: 0.27 })], [0.014, knockGrain]);
const castle = mix('Castle', [0, knock], [0.079, knock]);

function note(frequency: number, decay: number, volume: number) {
  return voice({ wave: 'sine', frequency, attack: 0.009, decay, volume });
}
const promotion = mix('Promotion', [0, knock], [0.043, note(523.25, 0.15, 0.11)], [0.104, note(783.99, 0.23, 0.085)]);
const check = mix('Check', [0.047, note(659.25, 0.16, 0.105)]);
const gameOver = mix('Game finished', [0.065, note(392, 0.24, 0.13)], [0.139, note(523.25, 0.31, 0.09)]);

export function unlockSound(): void {
  if (!audio.muted && !audio.ready) {
    try { audio.resume(); } catch { /* The game can still run when audio output is unavailable. */ }
  }
}

export function setSoundEnabled(enabled: boolean): void {
  audio.muted = !enabled;
  if (!enabled) audio.stopAll();
}

export function playMoveSound(move: Move, inCheck: boolean, finished: boolean): void {
  if (audio.muted) return;
  const clip = move.promotion ? promotion : move.special === 'king castle' || move.special === 'queen castle' ? castle
    : move.capture ? capture : knock;
  audio.play(clip, { pitch: clip === knock ? 0.96 + (move.to % 7) * 0.014 : 1 });
  if (finished) audio.play(gameOver);
  else if (inCheck) audio.play(check);
}

export function playDrawSound(): void {
  if (!audio.muted) audio.play(gameOver);
}

export function stopSounds(): void { audio.stopAll(); }
