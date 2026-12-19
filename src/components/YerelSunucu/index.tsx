import { useState, useEffect } from 'react';
import { Wifi, Play, Square, Shield, ExternalLink } from 'lucide-react';
import { openUrl } from '@tauri-apps/plugin-opener';
import {
  isTauri,
  sunucuDurum,
  sunucuBaslat,
  sunucuDurdur,
  metinPanoyaKopyala,
  type SunucuDurum,
} from '../../lib/tauri';
import CopyMorph from '../../design/CopyMorph';

export default function YerelSunucu() {
  const [durum, setDurum] = useState<SunucuDurum | null>(null);
  const [port, setPort] = useState('8089');
  const [pin, setPin] = useState('');
  const [islem, setIslem] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [kopyalanan, setKopyalanan] = useState<'web' | 'opds' | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    sunucuDurum()
      .then((d) => {
        setDurum(d);
        setPort(String(d.port));
      })
      .catch(console.error);
  }, []);

  const baslat = async () => {
    if (!isTauri()) return;
    setIslem(true);
    setHata(null);
    try {
      const p = Math.max(1024, Math.min(65535, Number(port) || 8089));
      const d = await sunucuBaslat(p, pin.trim() || undefined);
      setDurum(d);
    } catch (e) {
      setHata(String(e));
    } finally {
      setIslem(false);
    }
  };

  const durdur = async () => {
    if (!isTauri()) return;
    setIslem(true);
    try {
      const d = await sunucuDurdur();
      setDurum(d);
    } finally {
      setIslem(false);
    }
  };

  const kopyala = async (tip: 'web' | 'opds', url: string) => {
    if (isTauri()) await metinPanoyaKopyala(url).catch(() => {});
    else await navigator.clipboard?.writeText(url);
    setKopyalanan(tip);
    setTimeout(() => setKopyalanan(null), 1600);
  };

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '26px 32px', background: 'var(--surface-bg)' }}>
      <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div>
          <h1 className="display-font" style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 600 }}>
            Yerel ağ içerik sunucusu
          </h1>
          <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
            Aynı Wi-Fi ağındaki telefon, tablet, Kobo veya KOReader cihazından kütüphanene ulaşıp tek dokunuşla kitap indir.
          </div>
        </div>

        {/* Durum ve başlat/durdur kartı */}
        <div style={{
          padding: 20, background: 'var(--surface-inspector)',
          border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-panel)',
          display: 'flex', flexDirection: 'column', gap: 16,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{
                width: 40, height: 40, borderRadius: 'var(--radius-control)',
                background: durum?.calisiyor ? 'var(--surface-active)' : 'var(--surface-elevated)',
                color: durum?.calisiyor ? 'var(--status-ok)' : 'var(--ink-muted)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Wifi size={20} />
              </div>
              <div>
                <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
                  {durum?.calisiyor ? 'Sunucu yayında' : 'Sunucu kapalı'}
                </div>
                <div className="tabular" style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                  Yerel IP: {durum?.lan_ip ?? '—'} · Port {durum?.port ?? port}
                </div>
              </div>
            </div>

            {durum?.calisiyor ? (
              <button
                type="button"
                disabled={islem}
                onClick={durdur}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 7,
                  padding: '8px 16px', fontSize: 13, fontWeight: 500,
                  background: 'var(--status-danger)', color: '#FAF7F1',
                  border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                }}
              >
                <Square size={13} fill="currentColor" /> Sunucuyu durdur
              </button>
            ) : (
              <button
                type="button"
                disabled={islem}
                onClick={baslat}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 7,
                  padding: '8px 18px', fontSize: 13, fontWeight: 500,
                  background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                  border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                }}
              >
                <Play size={13} fill="currentColor" /> Sunucuyu başlat
              </button>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>Port</label>
              <input
                type="number"
                disabled={durum?.calisiyor}
                value={port}
                onChange={(e) => setPort(e.target.value)}
                style={{
                  width: '100%', padding: '7px 10px', fontSize: 13,
                  background: 'var(--surface-bg)', color: 'var(--ink-primary)',
                  border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)', outline: 'none',
                }}
              />
            </div>
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
                <Shield size={11} /> İsteğe bağlı erişim PIN kodu
              </label>
              <input
                type="password"
                disabled={durum?.calisiyor}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Boş bırakırsan ağdaki cihazlar doğrudan bağlanır"
                style={{
                  width: '100%', padding: '7px 10px', fontSize: 13,
                  background: 'var(--surface-bg)', color: 'var(--ink-primary)',
                  border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)', outline: 'none',
                }}
              />
            </div>
          </div>

          {hata && <div style={{ fontSize: 12.5, color: 'var(--status-danger)' }}>{hata}</div>}
        </div>

        {/* Bağlantı adresleri */}
        {durum?.calisiyor && (
          <div style={{
            padding: 20, background: 'var(--surface-inspector)',
            border: '1px solid var(--brand-accent)', borderRadius: 'var(--radius-panel)',
            display: 'flex', flexDirection: 'column', gap: 14,
          }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 5 }}>
                Web tarayıcı adresi (Telefon, Tablet, Kobo, Kindle)
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div className="selectable" style={{
                  flex: 1, padding: '8px 11px', fontFamily: 'var(--font-mono)', fontSize: 13,
                  background: 'var(--surface-bg)', border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)',
                }}>
                  {durum.web_url}
                </div>
                <button type="button" onClick={() => kopyala('web', durum.web_url)} style={urlBtn}>
                  <CopyMorph done={kopyalanan === 'web'} size={13} /> Kopyala
                </button>
                <button type="button" onClick={() => openUrl(durum.web_url).catch(() => {})} style={urlBtn}>
                  <ExternalLink size={13} /> Aç
                </button>
              </div>
            </div>

            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 5 }}>
                OPDS katalog adresi (KOReader, Moon+ Reader, PocketBook)
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div className="selectable" style={{
                  flex: 1, padding: '8px 11px', fontFamily: 'var(--font-mono)', fontSize: 13,
                  background: 'var(--surface-bg)', border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)',
                }}>
                  {durum.opds_url}
                </div>
                <button type="button" onClick={() => kopyala('opds', durum.opds_url)} style={urlBtn}>
                  <CopyMorph done={kopyalanan === 'opds'} size={13} /> Kopyala
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const urlBtn: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6,
  padding: '8px 12px', fontSize: 12.5, fontWeight: 500,
  background: 'var(--surface-elevated)', color: 'var(--ink-primary)',
  border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
};
