import { useEffect, useRef } from 'react';
import type { SutunAyari } from '../../types/gorunum';

interface Props {
  x:             number;
  y:             number;
  sutunlar:      SutunAyari[];
  onSutunToggle: (id: string) => void;
  onSifirla:     () => void;
  onKapat:       () => void;
}

export default function SutunMenu({ x, y, sutunlar, onSutunToggle, onSifirla, onKapat }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onKapat();
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [onKapat]);

  const clampedX = Math.min(x, window.innerWidth  - 200);
  const clampedY = Math.min(y, window.innerHeight - 400);

  return (
    <div
      ref={ref}
      style={{
        position: 'fixed',
        zIndex: 200,
        left: clampedX,
        top: clampedY,
        minWidth: 192,
        background: 'var(--surface-inspector)',
        border: '1px solid var(--line-strong)',
        borderRadius: 'var(--radius-panel)',
        boxShadow: '0 10px 30px rgba(0,0,0,0.22)',
        padding: '6px 0',
        fontSize: 13,
      }}
    >
      <div style={{ padding: '4px 12px 6px', fontSize: 11.5, fontWeight: 600, color: 'var(--ink-muted)' }}>
        Görünür sütunlar
      </div>
      {sutunlar
        .filter((s) => s.id !== 'kapak')
        .map((sutun) => (
          <label
            key={sutun.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 12px',
              cursor: 'pointer',
              color: 'var(--ink-primary)',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-hover)')}
            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
          >
            <input
              type="checkbox"
              checked={sutun.gorunur}
              onChange={() => onSutunToggle(sutun.id)}
              style={{ accentColor: 'var(--brand-accent)' }}
            />
            {sutun.baslik}
          </label>
        ))}
      <div style={{ borderTop: '1px solid var(--line-subtle)', margin: '6px 0' }} />
      <button
        type="button"
        onClick={() => { onSifirla(); onKapat(); }}
        style={{
          width: '100%',
          padding: '6px 12px',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          color: 'var(--ink-muted)',
          fontSize: 12,
          textAlign: 'left',
        }}
        onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-hover)')}
        onMouseLeave={(e) => (e.currentTarget.style.background = 'none')}
      >
        Varsayılana döndür
      </button>
    </div>
  );
}
