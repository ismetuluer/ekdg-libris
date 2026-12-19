import { useState } from 'react';
import { Search, Loader2, BookOpen, FileText } from 'lucide-react';
import { isTauri, kitapIciAra, type IcerikAramaSonucu } from '../../lib/tauri';
import { useKitapStore } from '../../stores/kitapStore';

interface Props {
  onEpubAc?: (kitapId: number, bolum?: number) => void;
}

export default function IcerikArama({ onEpubAc }: Props) {
  const { tamDetayAc } = useKitapStore();
  const [sorgu, setSorgu] = useState('');
  const [sonuclar, setSonuclar] = useState<IcerikAramaSonucu[]>([]);
  const [araniyor, setAraniyor] = useState(false);
  const [arandi, setArandi] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const ara = async () => {
    const temiz = sorgu.trim();
    if (temiz.length < 2 || !isTauri()) return;
    setAraniyor(true);
    setHata(null);
    setArandi(true);
    try {
      const res = await kitapIciAra(temiz, 80);
      setSonuclar(res);
    } catch (e) {
      setHata(String(e));
    } finally {
      setAraniyor(false);
    }
  };

  const vurgula = (metin: string, q: string) => {
    const idx = metin.toLocaleLowerCase('tr-TR').indexOf(q.trim().toLocaleLowerCase('tr-TR'));
    if (idx < 0 || !q.trim()) return metin;
    const son = idx + q.trim().length;
    return (
      <>
        {metin.slice(0, idx)}
        <mark style={{ background: 'var(--surface-active)', color: 'var(--brand-accent)', fontWeight: 600, padding: '0 2px', borderRadius: 2 }}>
          {metin.slice(idx, son)}
        </mark>
        {metin.slice(son)}
      </>
    );
  };

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '24px 32px', background: 'var(--surface-bg)' }}>
      <div style={{ maxWidth: 860, margin: '0 auto' }}>
        <h1 className="display-font" style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 600 }}>
          Kitap içi tam metin arama
        </h1>
        <div style={{ fontSize: 13, color: 'var(--ink-muted)', marginBottom: 18 }}>
          EPUB bölümlerinin ve PDF sayfalarının metin içeriğinde kelime veya alıntı ara.
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          <div style={{ flex: 1, position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }} />
            <input
              value={sorgu}
              onChange={(e) => setSorgu(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') ara(); }}
              placeholder="Örneğin bir kavram, yer adı veya hatırladığın bir cümle…"
              style={{
                width: '100%', padding: '10px 14px 10px 36px', fontSize: 13.5,
                background: 'var(--surface-inspector)', color: 'var(--ink-primary)',
                border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', outline: 'none',
              }}
            />
          </div>
          <button
            type="button"
            disabled={araniyor || sorgu.trim().length < 2}
            onClick={ara}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              padding: '0 18px', fontSize: 13, fontWeight: 500,
              background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
              border: 'none', borderRadius: 'var(--radius-control)',
              cursor: araniyor ? 'wait' : 'pointer',
              opacity: sorgu.trim().length < 2 ? 0.5 : 1,
            }}
          >
            {araniyor ? <Loader2 size={15} className="ekdg-spin" /> : <Search size={15} />}
            {araniyor ? 'Taranıyor…' : 'Metinde ara'}
          </button>
        </div>

        {hata && (
          <div style={{ padding: 12, marginBottom: 14, fontSize: 12.5, color: 'var(--status-danger)', background: 'var(--surface-inspector)', borderRadius: 'var(--radius-control)' }}>
            {hata}
          </div>
        )}

        {araniyor && (
          <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13 }}>
            EPUB ve PDF içerikleri taranıyor, kitap sayısına göre birkaç saniye sürebilir…
          </div>
        )}

        {!araniyor && arandi && sonuclar.length === 0 && (
          <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13.5 }}>
            Bu ifade hiçbir kitap metninde bulunamadı.
          </div>
        )}

        {!araniyor && sonuclar.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="tabular" style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 4 }}>
              {sonuclar.length} kitapta eşleşme bulundu
            </div>
            {sonuclar.map((s) => (
              <div
                key={`${s.kitap_id}-${s.konum}`}
                style={{
                  display: 'flex', gap: 14, padding: 14,
                  background: 'var(--surface-inspector)',
                  border: '1px solid var(--line-subtle)',
                  borderRadius: 'var(--radius-panel)',
                }}
              >
                <div style={{
                  width: 48, height: 70, flexShrink: 0, borderRadius: 4, overflow: 'hidden',
                  background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)',
                }}>
                  {s.kapak_dosya && (
                    <img src={s.kapak_dosya} alt="" loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  )}
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ink-primary)' }}>{s.baslik}</div>
                    <span style={{ fontSize: 11, color: 'var(--brand-accent)', fontWeight: 600, flexShrink: 0 }}>
                      {s.dosya_turu.toUpperCase()} · {s.konum}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
                    {s.yazar.join(', ') || 'Yazar belirtilmemiş'}
                  </div>
                  <p className="selectable" style={{ margin: '8px 0 10px', fontSize: 13, lineHeight: 1.6, color: 'var(--ink-secondary)' }}>
                    {vurgula(s.alinti, sorgu)}
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {s.dosya_turu === 'epub' && onEpubAc && (
                      <button
                        type="button"
                        onClick={() => onEpubAc(s.kitap_id, s.bolum_no ?? 0)}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 5,
                          padding: '5px 11px', fontSize: 12, fontWeight: 500,
                          background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                          border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                        }}
                      >
                        <BookOpen size={12} /> Okuyucuda aç
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => tamDetayAc(s.kitap_id)}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5,
                        padding: '5px 11px', fontSize: 12,
                        background: 'transparent', color: 'var(--ink-secondary)',
                        border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                      }}
                    >
                      <FileText size={12} /> Kitap kartı
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
