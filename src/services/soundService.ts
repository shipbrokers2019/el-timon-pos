const SOUND_MUTE_KEY = 'eltimon_sound_muted_v1';

export function isSoundMuted(): boolean {
  if (typeof localStorage === 'undefined') return false;
  return localStorage.getItem(SOUND_MUTE_KEY) === '1';
}

export function setSoundMuted(muted: boolean): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(SOUND_MUTE_KEY, muted ? '1' : '0');
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

function playToneSequence(notes: Array<{ freq: number; start: number; duration: number; gain: number }>): void {
  if (isSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.start);
      gainNode.gain.setValueAtTime(0.0001, now + note.start);
      gainNode.gain.exponentialRampToValueAtTime(note.gain, now + note.start + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(
        0.0001,
        now + note.start + note.duration,
      );
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1000);
  } catch {
    // Ignore autoplay restrictions before user interaction
  }
}

/** Crisp double chime for Cocina when a new comanda arrives. */
export function playKitchenNewOrderChime(): void {
  playToneSequence([
    { freq: 659.25, start: 0, duration: 0.16, gain: 0.18 },
    { freq: 880, start: 0.18, duration: 0.24, gain: 0.2 },
  ]);
}

/** Pleasant ascending triad for Mesonero when Cocina marks an order ready to pick up. */
export function playOrderReadyChime(): void {
  playToneSequence([
    { freq: 523.25, start: 0, duration: 0.12, gain: 0.16 },
    { freq: 659.25, start: 0.12, duration: 0.12, gain: 0.18 },
    { freq: 783.99, start: 0.24, duration: 0.24, gain: 0.2 },
  ]);
}
