import type { CustomSound, SoundPresetId } from '../shared/chatLogic';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function isAudioContextRunning(): boolean {
  if (!sharedAudioCtx) return false;
  return sharedAudioCtx.state === 'running';
}

export async function unlockAudioContext(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number
): void {
  const startTime = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), startTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

function synthesizePreset(ctx: AudioContext, preset: SoundPresetId, volume: number): void {
  const v = Math.max(0.01, Math.min(1, volume)) * 0.35;

  switch (preset) {
    case 'studio-chime':
      playTone(ctx, 587.33, 0, 0.22, 'sine', v);
      playTone(ctx, 880, 0.09, 0.34, 'sine', v * 0.9);
      break;
    case 'broadcast-ping':
      playTone(ctx, 1046.5, 0, 0.14, 'triangle', v * 0.9);
      playTone(ctx, 1318.51, 0.08, 0.24, 'sine', v * 0.8);
      break;
    case 'warm-marimba':
      playTone(ctx, 440, 0, 0.18, 'triangle', v);
      playTone(ctx, 554.37, 0.1, 0.24, 'triangle', v * 0.95);
      playTone(ctx, 659.25, 0.2, 0.26, 'sine', v * 0.85);
      break;
    case 'crystal-bell':
      playTone(ctx, 1174.66, 0, 0.45, 'sine', v * 0.85);
      playTone(ctx, 1760, 0.05, 0.55, 'sine', v * 0.55);
      playTone(ctx, 2349.32, 0.12, 0.5, 'sine', v * 0.35);
      break;
    case 'arcade-coin':
      playTone(ctx, 987.77, 0, 0.08, 'square', v * 0.38);
      playTone(ctx, 1318.51, 0.075, 0.22, 'square', v * 0.38);
      break;
    case 'subtle-knock':
      playTone(ctx, 210, 0, 0.07, 'sine', v * 1.1);
      playTone(ctx, 150, 0.06, 0.09, 'triangle', v * 0.8);
      break;
  }
}

export async function playAlertSound(
  soundId: string,
  volume: number,
  customSounds: CustomSound[]
): Promise<{ played: boolean; reason?: string }> {
  if (volume <= 0) {
    return { played: false, reason: 'muted' };
  }

  const custom = customSounds.find((s) => s.id === soundId);
  if (custom) {
    try {
      const audio = new Audio(custom.dataUrl);
      audio.volume = Math.max(0, Math.min(1, volume));
      await audio.play();
      return { played: true };
    } catch {
      return { played: false, reason: 'blocked' };
    }
  }

  const ctx = getAudioContext();
  if (!ctx) {
    return { played: false, reason: 'unsupported' };
  }

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') {
      return { played: false, reason: 'blocked' };
    }
    synthesizePreset(ctx, soundId as SoundPresetId, volume);
    return { played: true };
  } catch {
    return { played: false, reason: 'blocked' };
  }
}
