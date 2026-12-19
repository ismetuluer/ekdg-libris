/* EKDG Libris ortak yay (spring) hareket motoru — Meetin fizik modeli (k=380, c=28, m=1) */

export interface SpringConfig {
  stiffness: number;
  damping:   number;
  mass?:     number;
}

export const YAY: SpringConfig = { stiffness: 380, damping: 28, mass: 1 };
export const YAY_SURE_KISA_MS = 220;

export function springValue(cfg: SpringConfig, t: number): number {
  if (t <= 0) return 0;
  const m = cfg.mass ?? 1;
  const w0 = Math.sqrt(cfg.stiffness / m);
  const zeta = cfg.damping / (2 * Math.sqrt(cfg.stiffness * m));

  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * w0 * t);
    return 1 - decay * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
  }
  if (zeta === 1) {
    return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  }
  const s = w0 * Math.sqrt(zeta * zeta - 1);
  const r1 = -zeta * w0 + s;
  const r2 = -zeta * w0 - s;
  return 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1);
}

export function settleTime(cfg: SpringConfig, epsilon = 0.01): number {
  const step = 0.001;
  let last = 0;
  for (let t = 0; t <= 4; t += step) {
    if (Math.abs(springValue(cfg, t) - 1) > epsilon) last = t;
  }
  return last + step;
}

export function springDurationMs(cfg: SpringConfig): number {
  return Math.round((settleTime(cfg) * 1000) / 10) * 10;
}

export function springLinearEasing(cfg: SpringConfig, samples = 32): string {
  const duration = settleTime(cfg);
  const points: string[] = [];
  for (let i = 0; i < samples; i++) {
    const v = springValue(cfg, (duration * i) / (samples - 1));
    points.push(String(Math.round(v * 10000) / 10000));
  }
  points[0] = '0';
  points[samples - 1] = '1';
  return `linear(${points.join(', ')})`;
}

let yuklendi = false;

export function yayDegiskenleriniYukle(): void {
  if (yuklendi || typeof document === 'undefined') return;
  yuklendi = true;
  const root = document.documentElement;
  root.style.setProperty('--yay-egri', springLinearEasing(YAY));
  root.style.setProperty('--yay-sure', `${springDurationMs(YAY)}ms`);
  root.style.setProperty('--yay-sure-kisa', `${YAY_SURE_KISA_MS}ms`);
}
