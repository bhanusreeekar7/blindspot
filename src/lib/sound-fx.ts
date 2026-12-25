/**
 * Subtle zero-dependency Web Audio UI cues for live canvas mutations
 * (fault alert pulse & emerald heal chime).
 */
export function playCanvasCue(type: "fault" | "heal" | "reveal"): void {
  if (typeof window === "undefined") return;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, dur: number, gainPeak: number, wave: OscillatorType) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };

    if (type === "fault") {
      playTone(220, now, 0.14, 0.09, "sawtooth");
      playTone(175, now + 0.16, 0.22, 0.1, "sawtooth");
    } else if (type === "heal") {
      playTone(523.25, now, 0.14, 0.08, "triangle");
      playTone(659.25, now + 0.1, 0.16, 0.08, "triangle");
      playTone(783.99, now + 0.2, 0.24, 0.09, "triangle");
    } else {
      playTone(440, now, 0.1, 0.05, "sine");
    }

    setTimeout(() => void ctx.close().catch(() => {}), 700);
  } catch {
    // Ignore autoplay-blocked cues
  }
}
