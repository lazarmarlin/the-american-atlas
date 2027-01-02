/** A short two-note chime (a new City squares card in Drive mode), made on the spot: nothing to download. */
let ctx: AudioContext | null = null;

export function chime() {
  try {
    ctx ??= new AudioContext();
    void ctx.resume?.();
    const at = ctx.currentTime + 0.02;
    [659.25, 987.77].forEach((f, i) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      const t = at + i * 0.18;
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      o.connect(g).connect(ctx!.destination);
      o.start(t);
      o.stop(t + 0.65);
    });
  } catch {
    /* no sound here */
  }
}
