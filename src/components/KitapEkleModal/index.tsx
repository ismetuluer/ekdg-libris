import { useState } from 'react';
import { X, Search, FolderOpen, BookPlus, Loader2 } from 'lucide-react';
import { isTauri, kitapEkleManuel, internettenMetaAra } from '../../lib/tauri';
import { useKitapStore } from '../../stores/kitapStore';

interface Props {
  onKapat: () => void;
  onToast: (msg: string) => void;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '6px 9px',
  fontSize: 12.5,
  background: 'var(--surface-bg)',
  color: 'var(--ink-primary)',
  border: '1px solid var(--line-strong)',
  borderRadius: 'var(--radius-control)',
  outline: 'none',
  fontFamily: 'inherit',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 11.5,
  fontWeight: 500,
  color: 'var(--ink-muted)',
  marginBottom: 4,
};

export default function KitapEkleModal({ onKapat, onToast }: Props) {
  const { kitaplariYukle, filtreSecenekYukle } = useKitapStore();

  const [dosyaTuru, setDosyaTuru] = useState<'basili' | 'epub' | 'pdf'>('basili');
  const [dosyaYolu, setDosyaYolu] = useState('');
  const [baslik, setBaslik] = useState('');
  const [yazar, setYazar] = useState('');
  const [yayinevi, setYayinevi] = useState('');
  const [cevirmen, setCevirmen] = useState('');
  const [yil, setYil] = useState('');
  const [sayfa, setSayfa] = useState('');
  const [dil, setDil] = useState('tr');
  const [isbn, setIsbn] = useState('');
  const [tur, setTur] = useState('');
  const [seri, setSeri] = useState('');
  const [aciklama, setAciklama] = useState('');
  const [kapakUrl, setKapakUrl] = useState('');

  const [araniyor, setAraniyor] = useState(false);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  const dosyaSec = async () => {
    if (!isTauri()) return;
    const { open } = await import('@tauri-apps/plugin-dialog');
    const sec = await open({
      multiple: false,
      filters: [{ name: 'E-Kitap', extensions: ['epub', 'pdf'] }],
    });
    if (sec && typeof sec === 'string') {
      setDosyaYolu(sec);
      const lower = sec.toLowerCase();
      setDosyaTuru(lower.endsWith('.pdf') ? 'pdf' : 'epub');
      if (!baslik.trim()) {
        const ad = sec.split(/[\\/]/).pop()?.replace(/\.(epub|pdf)$/i, '') ?? '';
        setBaslik(ad);
      }
    }
  };

  const internettenAra = async () => {
    if (!isTauri()) return;
    if (!baslik.trim() && !isbn.trim()) {
      setHata('Aramak için başlık veya ISBN gir.');
      return;
    }
    setHata(null);
    setAraniyor(true);
    try {
      const m = await internettenMetaAra({
        baslik: baslik.trim() || isbn.trim(),
        yazar: yazar.trim() || undefined,
        isbn: isbn.trim() || undefined,
      });
      if (!m) {
        setHata('Kaynaklarda eşleşen kitap bulunamadı.');
      } else {
        if (m.baslik) setBaslik(m.baslik);
        if (m.yazar?.length) setYazar(m.yazar.join(', '));
        if (m.yayinevi) setYayinevi(m.yayinevi);
        if (m.cevirmen) setCevirmen(m.cevirmen);
        if (m.yayin_tarihi) setYil(m.yayin_tarihi);
        if (m.sayfa_sayisi) setSayfa(String(m.sayfa_sayisi));
        if (m.dil) setDil(m.dil);
        if (m.isbn13 || m.isbn) setIsbn(m.isbn13 ?? m.isbn ?? '');
        if (m.tur?.length) setTur(m.tur.join(', '));
        if (m.seri) setSeri(m.seri);
        if (m.aciklama) setAciklama(m.aciklama);
        if (m.kapak_url) setKapakUrl(m.kapak_url);
      }
    } catch (e) {
      setHata(String(e));
    } finally {
      setAraniyor(false);
    }
  };

  const kaydet = async () => {
    if (!baslik.trim()) {
      setHata('Kitap adı gerekli.');
      return;
    }
    if (!isTauri()) {
      onToast('Kitap ekleme masaüstü uygulamasında çalışır');
      return;
    }
    setHata(null);
    setKaydediliyor(true);
    try {
      await kitapEkleManuel({
        baslik: baslik.trim(),
        yazar: yazar.split(',').map((s) => s.trim()).filter(Boolean),
        dosya_turu: dosyaTuru,
        dosya_yolu: dosyaTuru === 'basili' ? null : (dosyaYolu.trim() || null),
        yayinevi: yayinevi.trim() || null,
        cevirmen: cevirmen.trim() || null,
        yayin_tarihi: yil.trim() || null,
        sayfa_sayisi: sayfa.trim() ? Number(sayfa) : null,
        dil: dil.trim() || null,
        tur: tur.split(',').map((s) => s.trim()).filter(Boolean),
        seri: seri.trim() || null,
        isbn: isbn.trim() || null,
        aciklama: aciklama.trim() || null,
        kapak_url: kapakUrl.trim() || null,
      });
      await kitaplariYukle();
      await filtreSecenekYukle();
      onToast('Kitap kataloğa eklendi');
      onKapat();
    } catch (e) {
      setHata(String(e));
    } finally {
      setKaydediliyor(false);
    }
  };

  return (
    <div
      onClick={onKapat}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(15, 13, 11, 0.58)',
        backdropFilter: 'blur(3px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 560, maxHeight: '88vh',
          background: 'var(--surface-inspector)',
          border: '1px solid var(--line-strong)',
          borderRadius: 'var(--radius-panel)',
          boxShadow: '0 24px 60px rgba(0,0,0,0.36)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}
      >
        {/* Başlık */}
        <div style={{
          padding: '14px 18px', borderBottom: '1px solid var(--line-subtle)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookPlus size={16} color="var(--brand-accent)" />
            <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--ink-primary)' }}>
              Kitap ekle
            </span>
          </div>
          <button
            type="button"
            onClick={onKapat}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-muted)', padding: 4 }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Form */}
        <div style={{ padding: 18, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Biçim seçimi */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{
              display: 'inline-flex', padding: 2, borderRadius: 'var(--radius-control)',
              background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)', gap: 2,
            }}>
              {([
                { id: 'basili', label: 'Matbu (basılı)' },
                { id: 'epub',   label: 'EPUB'           },
                { id: 'pdf',    label: 'PDF'            },
              ] as const).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setDosyaTuru(b.id)}
                  style={{
                    padding: '4px 11px', fontSize: 12,
                    fontWeight: dosyaTuru === b.id ? 600 : 400,
                    background: dosyaTuru === b.id ? 'var(--surface-inspector)' : 'transparent',
                    color: dosyaTuru === b.id ? 'var(--ink-primary)' : 'var(--ink-muted)',
                    border: 'none', borderRadius: 'calc(var(--radius-control) - 2px)', cursor: 'pointer',
                  }}
                >
                  {b.label}
                </button>
              ))}
            </div>

            {dosyaTuru !== 'basili' && (
              <button
                type="button"
                onClick={dosyaSec}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '5px 10px', fontSize: 12,
                  background: 'var(--surface-elevated)', color: 'var(--ink-secondary)',
                  border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                }}
              >
                <FolderOpen size={13} /> Dosya seç
              </button>
            )}
          </div>

          {dosyaTuru !== 'basili' && dosyaYolu && (
            <div className="selectable" style={{ fontSize: 11.5, fontFamily: 'var(--font-mono)', color: 'var(--ink-muted)', wordBreak: 'break-all' }}>
              {dosyaYolu}
            </div>
          )}

          {/* Başlık + İnternetten meta ara */}
          <div>
            <label style={labelStyle}>Kitap adı</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                value={baslik}
                onChange={(e) => setBaslik(e.target.value)}
                placeholder="Kitap adını yaz"
                style={{ ...inputStyle, flex: 1 }}
              />
              <button
                type="button"
                disabled={araniyor}
                onClick={internettenAra}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '6px 11px', fontSize: 12, fontWeight: 500, flexShrink: 0,
                  background: 'var(--surface-active)', color: 'var(--brand-accent)',
                  border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)',
                  cursor: araniyor ? 'wait' : 'pointer',
                }}
              >
                {araniyor ? <Loader2 size={13} className="ekdg-spin" /> : <Search size={13} />}
                Meta ara
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Yazar (virgülle ayır)</label>
              <input value={yazar} onChange={(e) => setYazar(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Yayınevi</label>
              <input value={yayinevi} onChange={(e) => setYayinevi(e.target.value)} style={inputStyle} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px 80px 90px', gap: 10 }}>
            <div>
              <label style={labelStyle}>ISBN</label>
              <input value={isbn} onChange={(e) => setIsbn(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Yıl</label>
              <input value={yil} onChange={(e) => setYil(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Sayfa</label>
              <input type="number" value={sayfa} onChange={(e) => setSayfa(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Dil</label>
              <input value={dil} onChange={(e) => setDil(e.target.value)} style={inputStyle} />
            </div>
          </div>

          <div>
            <label style={labelStyle}>Türler (virgülle ayır)</label>
            <input value={tur} onChange={(e) => setTur(e.target.value)} style={inputStyle} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={labelStyle}>Çevirmen</label>
              <input value={cevirmen} onChange={(e) => setCevirmen(e.target.value)} placeholder="İsteğe bağlı" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Seri</label>
              <input value={seri} onChange={(e) => setSeri(e.target.value)} placeholder="İsteğe bağlı" style={inputStyle} />
            </div>
          </div>

          <div>
            <label style={labelStyle}>Kapak URL (isteğe bağlı)</label>
            <input value={kapakUrl} onChange={(e) => setKapakUrl(e.target.value)} placeholder="https://…" style={inputStyle} />
          </div>

          <div>
            <label style={labelStyle}>Açıklama</label>
            <textarea rows={3} value={aciklama} onChange={(e) => setAciklama(e.target.value)} style={{ ...inputStyle, resize: 'vertical' }} />
          </div>

          {hata && (
            <div style={{ fontSize: 12, color: 'var(--status-danger)' }}>{hata}</div>
          )}
        </div>

        {/* Alt çubuk */}
        <div style={{
          padding: '12px 18px', borderTop: '1px solid var(--line-subtle)',
          background: 'var(--surface-elevated)',
          display: 'flex', justifyContent: 'flex-end', gap: 8,
        }}>
          <button
            type="button"
            onClick={onKapat}
            style={{
              padding: '7px 14px', fontSize: 12.5, background: 'transparent',
              color: 'var(--ink-secondary)', border: '1px solid var(--line-strong)',
              borderRadius: 'var(--radius-control)', cursor: 'pointer',
            }}
          >
            İptal
          </button>
          <button
            type="button"
            disabled={kaydediliyor}
            onClick={kaydet}
            style={{
              padding: '7px 16px', fontSize: 12.5, fontWeight: 500,
              background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
              border: 'none', borderRadius: 'var(--radius-control)',
              cursor: kaydediliyor ? 'wait' : 'pointer', opacity: kaydediliyor ? 0.65 : 1,
            }}
          >
            {kaydediliyor ? 'Ekleniyor…' : 'Kitabı ekle'}
          </button>
        </div>
      </div>
    </div>
  );
}
