import { useState, useEffect, useMemo } from 'react';
import { FolderOpen, Search, Settings } from 'lucide-react';
import CopyMorph from '../../design/CopyMorph';
import { useKitapStore } from '../../stores/kitapStore';
import { useGorunumStore } from '../../stores/gorunumStore';
import {
  isTauri,
  paylasimSablonUret,
  metinPanoyaKopyala,
  dosyaKlasorundeGoster,
} from '../../lib/tauri';

type Bicim = 'telegram' | 'forum_html' | 'forum_bbcode';

export default function ShareStudio() {
  const { kitaplar, seciliIdler } = useKitapStore();
  const { gorunumDegistir } = useGorunumStore();

  const [arama, setArama] = useState('');
  const [seciliId, setSeciliId] = useState<number | null>(() => seciliIdler[0] ?? kitaplar[0]?.id ?? null);
  const [bicim, setBicim] = useState<Bicim>('telegram');
  const [cikti, setCikti] = useState('');
  const [kopyalandi, setKopyalandi] = useState(false);

  const filtrelenen = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase('tr-TR');
    const liste = q
      ? kitaplar.filter((k) =>
          k.baslik.toLocaleLowerCase('tr-TR').includes(q) ||
          k.yazar.some((y) => y.toLocaleLowerCase('tr-TR').includes(q)),
        )
      : kitaplar;
    return liste.slice(0, 60);
  }, [kitaplar, arama]);

  const aktifKitap = useMemo(
    () => kitaplar.find((k) => k.id === seciliId) ?? filtrelenen[0] ?? null,
    [kitaplar, filtrelenen, seciliId],
  );

  useEffect(() => {
    if (!aktifKitap || !isTauri()) {
      setCikti('');
      return;
    }
    paylasimSablonUret(aktifKitap.id, bicim)
      .then(setCikti)
      .catch((e) => setCikti(`Üretilemedi: ${e}`));
  }, [aktifKitap?.id, bicim]);

  const kopyala = async () => {
    if (!cikti) return;
    if (isTauri()) {
      await metinPanoyaKopyala(cikti).catch(() => navigator.clipboard?.writeText(cikti));
    } else {
      await navigator.clipboard?.writeText(cikti);
    }
    setKopyalandi(true);
    setTimeout(() => setKopyalandi(false), 1800);
  };

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>
      {/* Sol: Kitap seçici */}
      <div style={{
        width: 280, flexShrink: 0,
        borderRight: '1px solid var(--line-subtle)',
        background: 'var(--surface-elevated)',
        display: 'flex', flexDirection: 'column', overflow: 'hidden',
      }}>
        <div style={{ padding: 12, borderBottom: '1px solid var(--line-subtle)' }}>
          <div style={{ position: 'relative' }}>
            <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }} />
            <input
              value={arama}
              onChange={(e) => setArama(e.target.value)}
              placeholder="Paylaşılacak kitabı ara"
              style={{
                width: '100%', padding: '6px 8px 6px 28px', fontSize: 12.5,
                background: 'var(--surface-inspector)', color: 'var(--ink-primary)',
                border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)', outline: 'none',
              }}
            />
          </div>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 6 }}>
          {filtrelenen.map((k) => {
            const aktif = aktifKitap?.id === k.id;
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => setSeciliId(k.id)}
                style={{
                  width: '100%', textAlign: 'left', border: 'none',
                  padding: '8px 10px', borderRadius: 'var(--radius-control)',
                  background: aktif ? 'var(--surface-active)' : 'transparent',
                  cursor: 'pointer', marginBottom: 2,
                }}
              >
                <div style={{
                  fontSize: 12.5, fontWeight: aktif ? 600 : 400,
                  color: aktif ? 'var(--brand-accent)' : 'var(--ink-primary)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {k.baslik}
                </div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {k.yazar[0] ?? 'Yazar yok'} · {k.dosyaTuru.toUpperCase()}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sağ: Şablon çıktısı ve dosya paylaşımı */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '24px 30px' }}>
        <div style={{ maxWidth: 740 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
            <h1 className="display-font" style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>
              Paylaşım
            </h1>
            <button
              type="button"
              onClick={() => gorunumDegistir('ayarlar')}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6,
                padding: '6px 11px', fontSize: 12,
                background: 'transparent', color: 'var(--ink-secondary)',
                border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
              }}
            >
              <Settings size={13} /> Şablonları düzenle
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            <div style={{
              display: 'inline-flex', padding: 2, borderRadius: 'var(--radius-control)',
              background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)', gap: 2,
            }}>
              {([
                { id: 'telegram',     label: 'Telegram'     },
                { id: 'forum_html',   label: 'Forum HTML'   },
                { id: 'forum_bbcode', label: 'Forum BBCode' },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setBicim(t.id)}
                  style={{
                    padding: '5px 12px', fontSize: 12.5,
                    fontWeight: bicim === t.id ? 600 : 400,
                    background: bicim === t.id ? 'var(--surface-inspector)' : 'transparent',
                    color: bicim === t.id ? 'var(--ink-primary)' : 'var(--ink-muted)',
                    border: 'none', borderRadius: 'calc(var(--radius-control) - 2px)', cursor: 'pointer',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              {aktifKitap?.dosyaYolu && (
                <button
                  type="button"
                  onClick={() => isTauri() && dosyaKlasorundeGoster(aktifKitap.id).catch(console.error)}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    padding: '6px 12px', fontSize: 12.5,
                    background: 'transparent', color: 'var(--ink-secondary)',
                    border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                  }}
                >
                  <FolderOpen size={13} /> Dosyayı göster
                </button>
              )}
              <button
                type="button"
                onClick={kopyala}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '6px 14px', fontSize: 12.5, fontWeight: 500,
                  background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                  border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                }}
              >
                <CopyMorph done={kopyalandi} size={14} />
                {kopyalandi ? 'Kopyalandı' : 'Panoya kopyala'}
              </button>
            </div>
          </div>

          {bicim === 'forum_html' && cikti && (
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 6 }}>
                Görsel HTML önizlemesi
              </div>
              <iframe
                title="Forum HTML görsel önizleme"
                sandbox=""
                srcDoc={`<!doctype html><html><head><style>body{margin:0;padding:16px;font-family:"Segoe UI",sans-serif;font-size:13.5px;line-height:1.6;color:#1F1B16;background:#FAF7F1;}h3{margin:0 0 8px;font-size:17px;}p{margin:5px 0;}</style></head><body>${cikti}</body></html>`}
                style={{
                  width: '100%',
                  height: 190,
                  border: '1px solid var(--line-subtle)',
                  borderRadius: 'var(--radius-panel)',
                  background: '#FAF7F1',
                }}
              />
            </div>
          )}

          <div
            className="selectable"
            style={{
              background: 'var(--surface-inspector)',
              border: '1px solid var(--line-subtle)',
              borderRadius: 'var(--radius-panel)',
              padding: 18,
              fontFamily: 'var(--font-mono)',
              fontSize: 12.5,
              lineHeight: 1.7,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              color: 'var(--ink-primary)',
              minHeight: 260,
            }}
          >
            {cikti || 'Soldan bir kitap seç.'}
          </div>
        </div>
      </div>
    </div>
  );
}
