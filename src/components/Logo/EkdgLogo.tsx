import type { CSSProperties } from 'react';

interface Props {
  size?: number;
  style?: CSSProperties;
}

/**
 * EKDG Libris — Mimari Sırtlar amblemi.
 * Açık ve koyu temaya CSS değişkenleriyle otomatik uyum sağlar.
 */
export default function EkdgLogo({ size = 28, style }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="EKDG Libris"
      style={{ display: 'block', flexShrink: 0, ...style }}
    >
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="14"
        fill="var(--surface-elevated)"
        stroke="var(--line-strong)"
        strokeWidth="2"
      />
      <rect x="13" y="16" width="8" height="30" rx="1.8" fill="var(--ink-primary)" />
      <rect x="15" y="20" width="4" height="1.8" rx="0.9" fill="var(--surface-elevated)" opacity="0.72" />
      <rect x="23" y="12" width="9" height="34" rx="1.8" fill="var(--ink-muted)" />
      <rect x="25.2" y="16.5" width="4.6" height="1.8" rx="0.9" fill="var(--surface-elevated)" opacity="0.82" />
      <rect x="34" y="19" width="7" height="27" rx="1.8" fill="var(--ink-primary)" opacity="0.86" />
      <g transform="rotate(-11 47 45)">
        <rect x="43" y="15" width="8.5" height="31" rx="1.8" fill="var(--brand-accent)" />
        <rect x="45.2" y="20" width="4" height="2" rx="1" fill="var(--brand-accent-ink)" opacity="0.88" />
      </g>
      <rect x="11" y="47.5" width="42" height="3.2" rx="1.6" fill="var(--ink-primary)" />
    </svg>
  );
}
