let ctx: AudioContext | null = null;
let primed = false;

export function primeAudio() {
  primed = true;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  ctx ??= new Ctx();
  void ctx.resume();
}

export function chime(kind: "go" | "win") {
  if (!ctx || !primed) return;
  void ctx.resume();
  const notes = kind === "win" ? [523, 784] : [392, 523];
  for (let i = 0; i < notes.length; i += 1) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = notes[i] ?? 440;
    osc.connect(gain);
    gain.connect(ctx.destination);
    const start = ctx.currentTime + i * 0.08;
    gain.gain.setValueAtTime(0.035, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);
    osc.start(start);
    osc.stop(start + 0.13);
  }
}
