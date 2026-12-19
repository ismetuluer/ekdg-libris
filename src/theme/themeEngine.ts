import { getHariciTemalar, isTauri, type HariciTema } from '../lib/tauri';

export interface TemaTanimi {
  id:       string;
  ad:       string;
  aciklama: string;
  yerlesik: boolean;
  yazar?:   string | null;
  css?:     string;
  onizleme: {
    bg:     string;
    shelf:  string;
    accent: string;
    yapi:   'arsiv' | 'galeri' | 'tezgah' | 'harici';
  };
}

export const YERLESIK_TEMALAR: TemaTanimi[] = [
  {
    id: 'arsiv',
    ad: 'Arşiv Kitaplığı',
    aciklama: 'Ahşap raf bölmeleri, derin cilt gölgeleri ve klasik editoryal düzen.',
    yerlesik: true,
    onizleme: { bg: '#F6F2EA', shelf: '#A78966', accent: '#9A462A', yapi: 'arsiv' },
  },
  {
    id: 'galeri',
    ad: 'Koleksiyon Stüdyosu',
    aciklama: 'Çerçevesiz galeri duvarı, ince mimari raf çıtası ve ferah yerleşim.',
    yerlesik: true,
    onizleme: { bg: '#FAF9F6', shelf: '#D3CEC2', accent: '#1F5C48', yapi: 'galeri' },
  },
  {
    id: 'tezgah',
    ad: 'Katalog Tezgahı',
    aciklama: 'Yüksek yoğunluk, keskin köşeler ve ince metal raf rayı.',
    yerlesik: true,
    onizleme: { bg: '#F3F3F0', shelf: '#BEB9AE', accent: '#8F6224', yapi: 'tezgah' },
  },
];

// ─── Meetin tarzı Görünüm renk paleti ve WCAG kontrast motoru ────────────────

export type RenkTokenId =
  | 'accent'
  | 'accentInk'
  | 'accentSoft'
  | 'bg'
  | 'elevated'
  | 'sidebar'
  | 'inspector'
  | 'ink'
  | 'inkSecondary';

export interface PaletAyarlari {
  mod:         'tema' | 'ozel';
  anaRenk:     string;
  ozelRenkler: Partial<Record<RenkTokenId, string>>;
}

export const VARSAYILAN_PALET: PaletAyarlari = {
  mod: 'tema',
  anaRenk: '#9A462A',
  ozelRenkler: {},
};

export interface TokenTanim {
  id:       RenkTokenId;
  cssVar:   string;
  ad:       string;
  aciklama: string;
  zeminId:  RenkTokenId;
}

export const RENK_TOKENLARI: TokenTanim[] = [
  { id: 'accent',       cssVar: '--brand-accent',     ad: 'Vurgu',           aciklama: 'düğme, odak, aktif simge',  zeminId: 'bg' },
  { id: 'accentInk',    cssVar: '--brand-accent-ink', ad: 'Vurgu üstü metin', aciklama: 'vurgu zeminindeki yazı',    zeminId: 'accent' },
  { id: 'accentSoft',   cssVar: '--surface-active',   ad: 'Zayıf vurgu',     aciklama: 'seçili satır, aktif sekme', zeminId: 'ink' },
  { id: 'bg',           cssVar: '--surface-bg',       ad: 'Zemin',           aciklama: 'ana çalışma alanı',         zeminId: 'ink' },
  { id: 'elevated',     cssVar: '--surface-elevated', ad: 'Yüzey',           aciklama: 'kart, üst çubuk, seçici',   zeminId: 'ink' },
  { id: 'sidebar',      cssVar: '--surface-sidebar',  ad: 'Kenar çubuğu',    aciklama: 'sol gezinme alanı',         zeminId: 'ink' },
  { id: 'inspector',    cssVar: '--surface-inspector',ad: 'İnceleme paneli', aciklama: 'sağ panel ve diyaloglar',   zeminId: 'ink' },
  { id: 'ink',          cssVar: '--ink-primary',      ad: 'Ana metin',       aciklama: 'başlıklar ve içerik',       zeminId: 'bg' },
  { id: 'inkSecondary', cssVar: '--ink-secondary',    ad: 'İkincil metin',   aciklama: 'etiketler ve alt bilgi',    zeminId: 'bg' },
];

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return [128, 128, 128];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const f = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
  return `#${f(r)}${f(g)}${f(b)}`;
}

export function hexToHsl(hex: string): [number, number, number] {
  const [r0, g0, b0] = hexToRgb(hex);
  const r = r0 / 255, g = g0 / 255, b = b0 / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

export function hslToHex(h: number, s: number, l: number): string {
  const hNorm = ((h % 360) + 360) % 360 / 360;
  const sNorm = Math.max(0, Math.min(100, s)) / 100;
  const lNorm = Math.max(0, Math.min(100, l)) / 100;
  if (sNorm === 0) {
    const v = Math.round(lNorm * 255);
    return rgbToHex(v, v, v);
  }
  const q = lNorm < 0.5 ? lNorm * (1 + sNorm) : lNorm + sNorm - lNorm * sNorm;
  const p = 2 * lNorm - q;
  const hue2rgb = (t0: number) => {
    let t = t0;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return rgbToHex(hue2rgb(hNorm + 1 / 3) * 255, hue2rgb(hNorm) * 255, hue2rgb(hNorm - 1 / 3) * 255);
}

function relLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** W3C WCAG 2.1 kontrast oranı (örn. 6.4) */
export function kontrastOrani(hexA: string, hexB: string): number {
  const l1 = relLuminance(hexA);
  const l2 = relLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/** 50..950 arası 10 kademeli önerilen ton skalası */
export function tonSkalasiUret(anaHex: string): { kademe: number; hex: string }[] {
  const [h, s] = hexToHsl(anaHex);
  const sat = Math.max(12, Math.min(68, s));
  const adimlar: [number, number][] = [
    [50, 96], [100, 90], [200, 80], [300, 68], [400, 56],
    [500, 45], [600, 36], [700, 28], [800, 20], [900, 14], [950, 9],
  ];
  return adimlar.map(([kademe, l]) => ({
    kademe,
    hex: hslToHex(h, kademe <= 100 || kademe >= 800 ? Math.min(sat, 26) : sat, l),
  }));
}

/** Ana renkten açık veya koyu mod için önerilen tüm yüzey ve metin tokenlarını üretir */
export function onerilenTokenlar(anaHex: string, koyu: boolean): Record<RenkTokenId, string> {
  const [h, s] = hexToHsl(anaHex);
  const mutedSat = Math.min(s, 14);
  if (koyu) {
    const accent = hslToHex(h, Math.max(28, Math.min(72, s)), 64);
    const accentInk = kontrastOrani(accent, '#141312') >= 4.5 ? '#141312' : '#FAF8F5';
    return {
      accent,
      accentInk,
      accentSoft:   hslToHex(h, Math.min(34, s), 20),
      bg:           hslToHex(h, mutedSat, 9),
      elevated:     hslToHex(h, mutedSat, 13),
      sidebar:      hslToHex(h, mutedSat, 11),
      inspector:    hslToHex(h, mutedSat, 12),
      ink:          hslToHex(h, Math.min(12, s), 92),
      inkSecondary: hslToHex(h, Math.min(10, s), 70),
    };
  }
  const accent = hslToHex(h, Math.max(30, Math.min(76, s)), 38);
  const accentInk = kontrastOrani(accent, '#FAF7F1') >= 4.5 ? '#FAF7F1' : '#181512';
  return {
    accent,
    accentInk,
    accentSoft:   hslToHex(h, Math.min(38, s), 90),
    bg:           hslToHex(h, mutedSat, 95),
    elevated:     hslToHex(h, mutedSat, 91),
    sidebar:      hslToHex(h, mutedSat, 89),
    inspector:    hslToHex(h, mutedSat, 97),
    ink:          hslToHex(h, Math.min(14, s), 13),
    inkSecondary: hslToHex(h, Math.min(12, s), 34),
  };
}

export function paletUygula(palet: PaletAyarlari | null | undefined, cozulmusMod: 'light' | 'dark') {
  const root = document.documentElement;
  if (!palet || palet.mod === 'tema') {
    for (const t of RENK_TOKENLARI) {
      root.style.removeProperty(t.cssVar);
    }
    return;
  }
  const onerilen = onerilenTokenlar(palet.anaRenk || '#9A462A', cozulmusMod === 'dark');
  for (const t of RENK_TOKENLARI) {
    const deger = palet.ozelRenkler[t.id] || onerilen[t.id];
    root.style.setProperty(t.cssVar, deger);
  }
}

// ─── Harici tema yükleme ─────────────────────────────────────────────────────

let yukluHariciTemalar: HariciTema[] = [];

export async function tumTemalariYukle(): Promise<TemaTanimi[]> {
  if (!isTauri()) {
    return YERLESIK_TEMALAR;
  }
  try {
    yukluHariciTemalar = await getHariciTemalar();
  } catch {
    yukluHariciTemalar = [];
  }
  const hariciler: TemaTanimi[] = yukluHariciTemalar.map((t) => ({
    id: t.id,
    ad: t.ad,
    aciklama: t.yazar ? `Harici tema · ${t.yazar}` : 'Harici tema paketi',
    yerlesik: false,
    yazar: t.yazar,
    css: t.css,
    onizleme: { bg: '#EAE6DF', shelf: '#8F8578', accent: '#6B5B45', yapi: 'harici' },
  }));
  return [...YERLESIK_TEMALAR, ...hariciler];
}

export function renkModuCoz(mod: string | null | undefined): 'light' | 'dark' {
  if (mod === 'dark' || mod === 'light') return mod;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function temaUygula(temaId: string, mod: string, palet?: PaletAyarlari | null) {
  const cozulmusMod = renkModuCoz(mod);
  document.documentElement.setAttribute('data-theme', cozulmusMod);
  document.documentElement.setAttribute('data-theme-id', temaId || 'arsiv');

  const existing = document.getElementById('ekdg-external-theme');
  const harici = yukluHariciTemalar.find((t) => t.id === temaId);
  if (harici && harici.css) {
    const styleEl = existing ?? document.createElement('style');
    styleEl.id = 'ekdg-external-theme';
    styleEl.textContent = harici.css;
    if (!existing) document.head.appendChild(styleEl);
  } else if (existing) {
    existing.remove();
  }

  paletUygula(palet, cozulmusMod);
}

export function fontUygula(fontUI: string | null, fontBoyut: number | null) {
  if (fontUI) {
    const ailesi = fontUI === 'system'
      ? '"Inter", "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif'
      : `"${fontUI}", "Inter", "Segoe UI", sans-serif`;
    document.documentElement.style.setProperty('--font-ui', ailesi);
    document.body.style.fontFamily = ailesi;
  }
  if (fontBoyut && !Number.isNaN(fontBoyut)) {
    document.documentElement.style.setProperty('--font-boyut', `${fontBoyut}px`);
    document.documentElement.style.fontSize = `${fontBoyut}px`;
  }
}

// ─── Kapak yoksa editoryal bez cilt paleti ───────────────────────────────────

const BEZ_CILT_PALETI = [
  { bg: '#5B2323', band: '#C99A5B' },
  { bg: '#274D5C', band: '#D9BC73' },
  { bg: '#2E3A2F', band: '#B5935A' },
  { bg: '#7A4528', band: '#E0C08B' },
  { bg: '#3D4C53', band: '#C7A66B' },
  { bg: '#422731', band: '#C49A6C' },
  { bg: '#4F5D3A', band: '#C8A96A' },
  { bg: '#253D47', band: '#B98E55' },
  { bg: '#5A4A38', band: '#D4B684' },
  { bg: '#34363A', band: '#B58B52' },
];

export function kitapSirtPaleti(id: number, sirtRengi: string | null): { bg: string; ink: string; band: string } {
  if (sirtRengi && /^#[0-9A-Fa-f]{6}$/.test(sirtRengi)) {
    const r = parseInt(sirtRengi.slice(1, 3), 16);
    const g = parseInt(sirtRengi.slice(3, 5), 16);
    const b = parseInt(sirtRengi.slice(5, 7), 16);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return {
      bg: sirtRengi,
      ink: lum > 150 ? '#1C1915' : '#F4ECE0',
      band: lum > 150 ? 'rgba(28,25,21,0.35)' : 'rgba(224,192,139,0.72)',
    };
  }
  const sec = BEZ_CILT_PALETI[Math.abs(id) % BEZ_CILT_PALETI.length];
  return { bg: sec.bg, ink: '#F4ECE0', band: sec.band };
}
