/**
 * Musique d'ambiance discrète 100 % programmatique (Web Audio).
 * Nappes harmoniques douces filtrées passe-bas pour accompagner les parties
 * sans jamais masquer les effets sonores ni télécharger de fichiers externes.
 */

import { subscribeAppLifecycle } from '../utils/native';

type Ctx = AudioContext;

let ctx: Ctx | null = null;
let masterGain: GainNode | null = null;
let filterNode: BiquadFilterNode | null = null;
let intervalId: number | null = null;
let stepIdx = 0;
let enabled = false;
let musicVolume = 0.35;
let bound = false;

const CHORDS: readonly (readonly number[])[] = [
  [196.0, 246.94, 293.66, 392.0], // Sol maj7 ouvert
  [174.61, 220.0, 261.63, 349.23], // Fa maj7
  [220.0, 261.63, 329.63, 392.0], // La m7
  [164.81, 246.94, 293.66, 369.99], // Mi m9
];

function getAudioContextCtor(): typeof AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
}

function ensureContext(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return false;
    if (!ctx) {
      ctx = new Ctor();
      filterNode = ctx.createBiquadFilter();
      filterNode.type = 'lowpass';
      filterNode.frequency.value = 640;
      filterNode.Q.value = 0.6;

      masterGain = ctx.createGain();
      masterGain.gain.value = enabled ? musicVolume * 0.09 : 0;

      filterNode.connect(masterGain);
      masterGain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended' && enabled) {
      void ctx.resume();
    }
    return true;
  } catch {
    return false;
  }
}

function playChord(): void {
  if (!enabled || !ctx || !filterNode || !masterGain) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  if (ctx.state !== 'running') return;

  const freqs = CHORDS[stepIdx % CHORDS.length];
  stepIdx += 1;
  const t0 = ctx.currentTime + 0.04;
  const dur = 4.6;

  for (let i = 0; i < freqs.length; i += 1) {
    try {
      const osc = ctx.createOscillator();
      const noteGain = ctx.createGain();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freqs[i], t0);
      osc.detune.setValueAtTime((i - 1.5) * 3.5, t0);

      noteGain.gain.setValueAtTime(0.0001, t0);
      noteGain.gain.linearRampToValueAtTime(i === 0 ? 0.34 : 0.22, t0 + 1.3);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(noteGain);
      noteGain.connect(filterNode);
      osc.start(t0);
      osc.stop(t0 + dur + 0.08);
    } catch {
      /* ignore node errors */
    }
  }
}

function startLoop(): void {
  if (typeof window === 'undefined') return;
  if (!enabled) return;
  if (!ensureContext()) return;
  if (intervalId === null) {
    playChord();
    intervalId = window.setInterval(playChord, 3800);
  }
}

function stopLoop(): void {
  if (typeof window !== 'undefined' && intervalId !== null) {
    window.clearInterval(intervalId);
    intervalId = null;
  }
}

function bindLifecycle(): void {
  if (bound || typeof window === 'undefined') return;
  bound = true;

  const unlockHandler = (): void => {
    if (enabled) {
      ensureContext();
      startLoop();
    }
  };
  const opts: AddEventListenerOptions = { passive: true };
  window.addEventListener('pointerdown', unlockHandler, opts);
  window.addEventListener('keydown', unlockHandler);

  document.addEventListener('visibilitychange', () => {
    if (!ctx || !masterGain) return;
    if (document.visibilityState === 'hidden') {
      masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    } else if (enabled) {
      if (ctx.state === 'suspended') void ctx.resume();
      masterGain.gain.setTargetAtTime(musicVolume * 0.09, ctx.currentTime, 0.25);
    }
  });

  subscribeAppLifecycle({
    onBackground: () => {
      if (!ctx || !masterGain) return;
      masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      if (ctx.state === 'running') {
        void ctx.suspend().catch(() => {});
      }
    },
    onActive: () => {
      if (!ctx || !masterGain) return;
      if (enabled) {
        if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
        masterGain.gain.setTargetAtTime(musicVolume * 0.09, ctx.currentTime, 0.25);
        startLoop();
      }
    },
  });
}

bindLifecycle();

export const ambientMusic = {
  unlock(): void {
    ensureContext();
    if (enabled) startLoop();
  },

  setEnabled(value: boolean): void {
    enabled = Boolean(value);
    if (enabled) {
      ensureContext();
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(musicVolume * 0.09, ctx.currentTime, 0.3);
      }
      startLoop();
    } else {
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      }
      stopLoop();
    }
  },

  setVolume(value: number): void {
    musicVolume = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0.35));
    if (masterGain && ctx && enabled) {
      masterGain.gain.setTargetAtTime(musicVolume * 0.09, ctx.currentTime, 0.08);
    }
  },
};
