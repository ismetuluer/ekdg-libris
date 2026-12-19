import { ArrowDown } from 'lucide-react';
import type { GuncellemeBilgisi, GuncellemeIlerleme } from '../../lib/tauri';

interface Props {
  info:          GuncellemeBilgisi | null;
  progress:      GuncellemeIlerleme | null;
  updating:      boolean;
  onStartUpdate: () => void;
}

export default function UpdateButton({
  info,
  progress,
  updating,
  onStartUpdate,
}: Props) {
  if (!info || !info.has_update) return null;

  const pct = progress?.percent ?? 0;
  let label = `Güncelle · v${info.latest_version}`;
  if (updating) {
    if (progress?.stage === 'verifying') label = 'SHA-256 doğrulanıyor…';
    else if (progress?.stage === 'installing') label = 'Yeniden başlatılıyor…';
    else label = `İndiriliyor %${pct}`;
  }

  const tip = info.can_self_update
    ? 'Arka planda indirir, SHA-256 ile doğrular ve yeni sürümle otomatik yeniden açar'
    : 'Yeni sürümü indirmek için GitHub Sürümler sayfasını açar';

  return (
    <div className={`merge-wrap ${updating ? 'merged' : 'separated'}`}>
      <button
        type="button"
        onClick={onStartUpdate}
        disabled={updating}
        title={tip}
        className="lg-specular"
        style={{
          position: 'relative',
          overflow: 'hidden',
          padding: '6px 12px',
          borderRadius: 999,
          fontSize: 12,
          fontWeight: 600,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          cursor: updating ? 'wait' : 'pointer',
          background: 'var(--surface-elevated)',
          color: 'var(--status-ok)',
          border: '1px solid color-mix(in srgb, var(--status-ok) 38%, transparent)',
        }}
      >
        <span
          style={{
            position: 'absolute',
            inset: '0 auto 0 0',
            width: `${updating ? pct : 0}%`,
            background: 'color-mix(in srgb, var(--status-ok) 18%, transparent)',
            transition: 'width 200ms ease',
            pointerEvents: 'none',
          }}
        />
        <span
          style={{
            position: 'relative',
            zIndex: 1,
            width: 7,
            height: 7,
            borderRadius: '50%',
            background: 'var(--status-ok)',
            flexShrink: 0,
          }}
        />
        <span className="tabular" style={{ position: 'relative', zIndex: 1, whiteSpace: 'nowrap' }}>
          {label}
        </span>
      </button>

      {/* Tıklandığında ana düğmenin içine eriyen sıvı damlacık */}
      <button
        type="button"
        onClick={onStartUpdate}
        disabled={updating}
        aria-label="Güncellemeyi başlat"
        title={tip}
        className="merge-droplet lg-specular"
        style={{
          width: 30,
          height: 30,
          borderRadius: '50%',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: updating ? 'wait' : 'pointer',
          background: 'var(--surface-elevated)',
          color: 'var(--status-ok)',
          border: '1px solid color-mix(in srgb, var(--status-ok) 38%, transparent)',
          padding: 0,
          flexShrink: 0,
        }}
      >
        <ArrowDown size={14} strokeWidth={2} />
      </button>
    </div>
  );
}
