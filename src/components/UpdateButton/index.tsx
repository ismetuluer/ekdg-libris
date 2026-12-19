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
  let label = `Güncelle v${info.latest_version}`;
  if (updating) {
    if (progress?.stage === 'verifying') label = 'SHA-256 doğrulanıyor';
    else if (progress?.stage === 'installing') label = 'Yeniden başlatılıyor';
    else label = `İndiriliyor %${pct}`;
  }

  const tip = info.can_self_update
    ? 'Yeni sürümü arka planda indirir, doğrular ve kurar'
    : 'Yeni sürüm sayfasını tarayıcıda açar';

  return (
    <button
      type="button"
      onClick={onStartUpdate}
      disabled={updating}
      title={tip}
      className="ekdg-control"
      style={{
        position: 'relative',
        overflow: 'hidden',
        height: 32,
        padding: '0 12px',
        borderRadius: 'var(--radius-control)',
        fontSize: 13,
        fontWeight: 500,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        cursor: updating ? 'wait' : 'pointer',
        background: 'var(--surface-elevated)',
        color: 'var(--ink-primary)',
        border: '1px solid var(--line-strong)',
      }}
    >
      <span
        style={{
          position: 'absolute',
          inset: 0,
          background: 'color-mix(in srgb, var(--status-ok) 14%, transparent)',
          transform: `scaleX(${updating ? pct / 100 : 0})`,
          transformOrigin: 'left center',
          transition: 'transform 160ms var(--yay-egri)',
          pointerEvents: 'none',
        }}
      />
      <span
        style={{
          position: 'relative',
          zIndex: 1,
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: 'var(--status-ok)',
          flexShrink: 0,
        }}
      />
      <span className="catalog-mono" style={{ position: 'relative', zIndex: 1, fontSize: 12, whiteSpace: 'nowrap' }}>
        {label}
      </span>
      {!updating && (
        <ArrowDown
          size={16}
          strokeWidth={1.5}
          style={{ position: 'relative', zIndex: 1, color: 'var(--ink-muted)', flexShrink: 0 }}
        />
      )}
    </button>
  );
}
