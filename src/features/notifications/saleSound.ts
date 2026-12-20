/**
 * Som curto de venda aprovada, feito no navegador (sem arquivo de áudio): duas notas subindo.
 * O navegador só deixa tocar depois que a pessoa já clicou na página; antes disso falha calado.
 */
let ctx: AudioContext | null = null;

export function playSaleSound(): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = ctx ?? new AC();
    if (ctx.state === "suspended") void ctx.resume();
    const t0 = ctx.currentTime + 0.01;
    const notes: [number, number][] = [[1046.5, 0], [1568, 0.11]]; // dó e sol, uma oitava acima do meio
    for (const [freq, at] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.16, t0 + at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.42);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + 0.45);
    }
  } catch { /* sem áudio neste navegador */ }
}
