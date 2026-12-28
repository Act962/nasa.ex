import confetti from "canvas-confetti";

// Confete de comemoração, no mesmo estilo do sorteio do Star Friends: uma explosão no meio e chuva pelas laterais.

export function firePlayConfetti() {
  const colors = ["#facc15", "#f97316", "#38bdf8", "#a855f7", "#22c55e", "#ffffff"];
  const options = { disableForReducedMotion: true, zIndex: 60, colors };
  confetti({ ...options, particleCount: 160, spread: 100, startVelocity: 55, origin: { y: 0.55 } });
  const endAt = Date.now() + 2200;
  const frame = () => {
    confetti({ ...options, particleCount: 6, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } });
    confetti({ ...options, particleCount: 6, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } });
    if (Date.now() < endAt) window.requestAnimationFrame(frame);
  };
  frame();
}
