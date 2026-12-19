import { useEffect, useState } from 'react';
import { FolderOpen, RefreshCw, Check, Palette } from 'lucide-react';
import { useGorunumStore } from '../../stores/gorunumStore';
import { moduleRegistry } from '../../sdk/registry';
import type { EkdgModule } from '../../sdk/types';
import type { TemaTanimi } from '../../theme/themeEngine';
import { isTauri, temaKlasoruAc, eklentiKlasoruAc } from '../../lib/tauri';

function TemaOnizlemeMinisi({ tema }: { tema: TemaTanimi }) {
  const { bg, shelf, accent, yapi } = tema.onizleme;
  return (
    <div style={{
      height: 70,
      borderRadius: 'var(--radius-control)',
      background: bg,
      border: '1px solid var(--line-subtle)',
      padding: yapi === 'tezgah' ? '8px 8px 0' : '10px 12px 0',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-end',
      overflow: 'hidden',
      marginBottom: 12,
    }}>
      <div style={{
        display: 'flex',
        alignItems: 'flex-end',
        gap: yapi === 'galeri' ? 6 : yapi === 'tezgah' ? 2 : 3,
        padding: '0 4px',
      }}>
        <span style={{ width: 9, height: 34, borderRadius: yapi === 'tezgah' ? 1 : 2, background: '#3C352E' }} />
        <span style={{ width: 12, height: 42, borderRadius: yapi === 'tezgah' ? 1 : 2, background: accent }} />
        <span style={{ width: 8, height: 30, borderRadius: yapi === 'tezgah' ? 1 : 2, background: '#5E6D61' }} />
        <span style={{ width: 14, height: 38, borderRadius: yapi === 'tezgah' ? 1 : 2, background: '#78634E' }} />
        <span style={{ width: 10, height: 33, borderRadius: yapi === 'tezgah' ? 1 : 2, background: '#495863' }} />
      </div>
      <div style={{
        height: yapi === 'galeri' ? 4 : yapi === 'tezgah' ? 6 : 9,
        margin: yapi === 'galeri' ? '0 2px 6px' : '0 -12px',
        borderRadius: yapi === 'galeri' ? 99 : 0,
        background: shelf,
      }} />
    </div>
  );
}

export default function ThemesPluginsView() {
  const { temalar, temaId, temaSec, temalariYenile, gorunumDegistir } = useGorunumStore();
  const [moduller, setModuller] = useState<EkdgModule[]>(() => moduleRegistry.getAll());

  useEffect(() => {
    return moduleRegistry.subscribe(() => setModuller(moduleRegistry.getAll()));
  }, []);

  return (
    <div style={{ padding: '24px 32px', overflowY: 'auto', height: '100%', maxWidth: 960 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <h1 className="display-font" style={{ margin: 0, fontSize: 28, fontWeight: 500, lineHeight: 1.15 }}>
          Temalar ve eklentiler
        </h1>
        <button type="button" onClick={() => gorunumDegistir('ayarlar')} style={secBtn}>
          <Palette size={16} strokeWidth={1.5} color="var(--ink-muted)" /> Renk ve görünüm
        </button>
      </div>

      {/* Yapısal Tema Paketleri */}
      <section style={{ marginBottom: 32 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 14, fontWeight: 500, color: 'var(--ink-primary)' }}>
            Yapısal temalar
          </h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => temalariYenile()} style={secBtn}>
              <RefreshCw size={16} strokeWidth={1.5} color="var(--ink-muted)" /> Yenile
            </button>
            <button type="button" onClick={() => isTauri() && temaKlasoruAc()} style={secBtn}>
              <FolderOpen size={16} strokeWidth={1.5} color="var(--ink-muted)" /> Klasörü aç
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 16 }}>
          {temalar.map((t) => {
            const aktif = temaId === t.id;
            return (
              <div
                key={t.id}
                onClick={() => temaSec(t.id)}
                style={{
                  background: 'var(--surface-inspector)',
                  border: `1px solid ${aktif ? 'var(--brand-accent)' : 'var(--line-subtle)'}`,
                  borderRadius: 'var(--radius-panel)',
                  padding: 16,
                  cursor: 'pointer',
                  transition: 'border-color 140ms var(--yay-egri)',
                }}
              >
                <TemaOnizlemeMinisi tema={t} />
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--ink-primary)' }}>{t.ad}</span>
                  {aktif && <Check size={16} strokeWidth={1.5} color="var(--brand-accent)" />}
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 4, lineHeight: 1.5 }}>
                  {t.aciklama}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Modüller ve Eklentiler */}
      <section>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 14, fontWeight: 500, color: 'var(--ink-primary)' }}>
            Modüller
          </h2>
          <button type="button" onClick={() => isTauri() && eklentiKlasoruAc()} style={secBtn}>
            <FolderOpen size={16} strokeWidth={1.5} color="var(--ink-muted)" /> Eklenti klasörü
          </button>
        </div>

        <div style={{
          border: '1px solid var(--line-subtle)',
          borderRadius: 'var(--radius-panel)',
          background: 'var(--surface-inspector)',
          overflow: 'hidden',
        }}>
          {moduller.map((m, idx) => (
            <div
              key={m.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                padding: '12px 16px',
                borderTop: idx > 0 ? '1px solid var(--line-subtle)' : 'none',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)' }}>{m.ad}</span>
                  <span className="tabular" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>v{m.versiyon}</span>
                  <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                    · {m.yerlesik ? 'Yerleşik' : 'Harici'}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                  {m.aciklama}
                </div>
              </div>

              <button
                onClick={() => moduleRegistry.setAktif(m.id, m.aktif === false)}
                style={{
                  padding: '5px 12px',
                  fontSize: 12,
                  fontWeight: 500,
                  borderRadius: 'var(--radius-control)',
                  border: '1px solid var(--line-subtle)',
                  background: m.aktif !== false ? 'var(--surface-active)' : 'transparent',
                  color: m.aktif !== false ? 'var(--brand-accent)' : 'var(--ink-muted)',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {m.aktif !== false ? 'Etkin' : 'Kapalı'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

const secBtn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '6px 11px',
  fontSize: 12,
  background: 'transparent',
  color: 'var(--ink-secondary)',
  border: '1px solid var(--line-subtle)',
  borderRadius: 'var(--radius-control)',
  cursor: 'pointer',
};
