import { useEffect, useState, useMemo } from 'react';
import { X, Search, Plus, Check, Ban, Trash2 } from 'lucide-react';
import {
  isTauri,
  getTumTurSozlugu,
  turCevirisiKaydetVeUygula,
  turCevirisiSil,
  yasakliTurEkle,
  yasakliTurSil,
  type TurSozluguPaketi,
} from '../../lib/tauri';
import { useKitapStore } from '../../stores/kitapStore';

interface Props {
  onKapat: () => void;
}

type AltSekme = 'eksik' | 'sozluk' | 'yasakli';

export default function TurSozluguModal({ onKapat }: Props) {
  const { kitaplariYukle, filtreSecenekYukle } = useKitapStore();
  const [paket, setPaket] = useState<TurSozluguPaketi | null>(null);
  const [sekme, setSekme] = useState<AltSekme>('eksik');
  const [arama, setArama] = useState('');
  const [eksikGirisler, setEksikGirisler] = useState<Record<string, string>>({});
  const [yeniIng, setYeniIng] = useState('');
  const [yeniTr, setYeniTr] = useState('');
  const [yeniYasak, setYeniYasak] = useState('');
  const [bildirim, setBildirim] = useState<string | null>(null);

  const yukle = async () => {
    if (!isTauri()) return;
    const p = await getTumTurSozlugu();
    setPaket(p);
    if (p.eksik_turler.length === 0 && sekme === 'eksik') {
      setSekme('sozluk');
    }
  };

  useEffect(() => {
    yukle().catch(console.error);
  }, []);

  const bildir = (m: string) => {
    setBildirim(m);
    setTimeout(() => setBildirim(null), 2600);
  };

  const cevirVeUygula = async (ing: string, tr: string) => {
    if (!ing.trim() || !tr.trim() || !isTauri()) return;
    const sayi = await turCevirisiKaydetVeUygula(ing.trim(), tr.trim());
    setEksikGirisler((prev) => {
      const k = { ...prev };
      delete k[ing];
      return k;
    });
    await yukle();
    await kitaplariYukle();
    await filtreSecenekYukle();
    bildir(sayi > 0 ? `Kaydedildi ve ${sayi} kitapta güncellendi.` : 'Sözlüğe eklendi.');
  };

  const yasakla = async (tur: string) => {
    if (!tur.trim() || !isTauri()) return;
    await yasakliTurEkle(tur.trim());
    await yukle();
    bildir(`"${tur}" yasaklı türlere eklendi.`);
  };

  const filtrelenenSozluk = useMemo(() => {
    if (!paket) return [];
    const q = arama.trim().toLocaleLowerCase('tr-TR');
    if (!q) return paket.sozluk;
    return paket.sozluk.filter(
      (g) =>
        g.ingilizce.toLocaleLowerCase('tr-TR').includes(q) ||
        g.turkce.toLocaleLowerCase('tr-TR').includes(q),
    );
  }, [paket, arama]);

  return (
    <div
      onClick={onKapat}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(15, 13, 11, 0.58)',
        backdropFilter: 'blur(3px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 720, height: '82vh',
          background: 'var(--surface-inspector)',
          border: '1px solid var(--line-strong)',
          borderRadius: 'var(--radius-panel)',
          boxShadow: '0 24px 64px rgba(0,0,0,0.36)',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
        }}
      >
        {/* Başlık */}
        <div style={{
          padding: '15px 20px', borderBottom: '1px solid var(--line-subtle)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div>
            <div style={{ fontSize: 15.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
              Tür çeviri sözlüğü
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 2 }}>
              {paket
                ? `${paket.sozluk.length} çeviri kayıtlı · ${paket.eksik_turler.length} çevrilmemiş tür bulundu`
                : 'Yükleniyor…'}
            </div>
          </div>
          <button
            type="button"
            onClick={onKapat}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-muted)', padding: 4 }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Sekmeler ve arama */}
        <div style={{
          padding: '10px 20px', borderBottom: '1px solid var(--line-subtle)',
          background: 'var(--surface-elevated)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
        }}>
          <div style={{ display: 'inline-flex', gap: 4 }}>
            <button type="button" onClick={() => setSekme('eksik')} style={tabBtn(sekme === 'eksik')}>
              Çevirisi eksik ({paket?.eksik_turler.length ?? 0})
            </button>
            <button type="button" onClick={() => setSekme('sozluk')} style={tabBtn(sekme === 'sozluk')}>
              Tüm sözlük ({paket?.sozluk.length ?? 0})
            </button>
            <button type="button" onClick={() => setSekme('yasakli')} style={tabBtn(sekme === 'yasakli')}>
              Yasaklı türler ({paket?.yasaklilar.length ?? 0})
            </button>
          </div>

          {sekme === 'sozluk' && (
            <div style={{ position: 'relative', width: 220 }}>
              <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }} />
              <input
                value={arama}
                onChange={(e) => setArama(e.target.value)}
                placeholder="Sözlükte ara…"
                style={{ ...inputStil, width: '100%', paddingLeft: 28 }}
              />
            </div>
          )}
        </div>

        {bildirim && (
          <div style={{
            padding: '8px 20px', background: 'var(--surface-active)', color: 'var(--brand-accent)',
            fontSize: 12.5, fontWeight: 500, borderBottom: '1px solid var(--line-subtle)',
          }}>
            {bildirim}
          </div>
        )}

        {/* İçerik */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
          {sekme === 'eksik' && (
            <div>
              {!paket || paket.eksik_turler.length === 0 ? (
                <div style={{ padding: 28, textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13 }}>
                  Kitaplığında çevirisi eksik tür bulunmadı.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {paket.eksik_turler.map((e) => (
                    <div
                      key={e.tur}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 10,
                        padding: '8px 12px', borderRadius: 'var(--radius-control)',
                        background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)',
                      }}
                    >
                      <div style={{ width: 210, flexShrink: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-primary)' }}>{e.tur}</div>
                        <div className="tabular" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{e.sayi} kitapta geçiyor</div>
                      </div>
                      <input
                        value={eksikGirisler[e.tur] ?? ''}
                        onChange={(ev) => setEksikGirisler((p) => ({ ...p, [e.tur]: ev.target.value }))}
                        placeholder="Türkçe karşılığı…"
                        style={{ ...inputStil, flex: 1 }}
                      />
                      <button
                        type="button"
                        disabled={!(eksikGirisler[e.tur] ?? '').trim()}
                        onClick={() => cevirVeUygula(e.tur, eksikGirisler[e.tur] ?? '')}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 5,
                          padding: '6px 11px', fontSize: 12, fontWeight: 500,
                          background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                          border: 'none', borderRadius: 'var(--radius-control)',
                          cursor: (eksikGirisler[e.tur] ?? '').trim() ? 'pointer' : 'default',
                          opacity: (eksikGirisler[e.tur] ?? '').trim() ? 1 : 0.45,
                        }}
                      >
                        <Check size={13} /> Uygula
                      </button>
                      <button
                        type="button"
                        onClick={() => yasakla(e.tur)}
                        title="Yasaklı türlere ekle"
                        style={{
                          padding: '6px 8px', background: 'transparent', color: 'var(--ink-muted)',
                          border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                        }}
                      >
                        <Ban size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {sekme === 'sozluk' && (
            <div>
              {/* Yeni ekle satırı */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                <input
                  value={yeniIng}
                  onChange={(e) => setYeniIng(e.target.value)}
                  placeholder="Yabancı / İngilizce tür (örn. Speculative Fiction)"
                  style={{ ...inputStil, flex: 1 }}
                />
                <input
                  value={yeniTr}
                  onChange={(e) => setYeniTr(e.target.value)}
                  placeholder="Türkçe karşılık (örn. Kurgusal Edebiyat)"
                  style={{ ...inputStil, flex: 1 }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (yeniIng.trim() && yeniTr.trim()) {
                      cevirVeUygula(yeniIng, yeniTr);
                      setYeniIng('');
                      setYeniTr('');
                    }
                  }}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5,
                    padding: '6px 13px', fontSize: 12.5, fontWeight: 500,
                    background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                    border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                  }}
                >
                  <Plus size={14} /> Ekle
                </button>
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: 'var(--surface-elevated)', textAlign: 'left', color: 'var(--ink-muted)' }}>
                    <th style={{ padding: '7px 10px' }}>Kaynak tür</th>
                    <th style={{ padding: '7px 10px' }}>Türkçe karşılık</th>
                    <th style={{ padding: '7px 10px', width: 88 }}>Kaynak</th>
                    <th style={{ width: 34 }} />
                  </tr>
                </thead>
                <tbody>
                  {filtrelenenSozluk.map((g) => (
                    <tr key={g.ingilizce} style={{ borderTop: '1px solid var(--line-subtle)' }}>
                      <td style={{ padding: '6px 10px', fontFamily: 'var(--font-mono)', fontSize: 12 }}>{g.ingilizce}</td>
                      <td style={{ padding: '6px 10px', color: 'var(--ink-primary)', fontWeight: 500 }}>{g.turkce}</td>
                      <td style={{ padding: '6px 10px', fontSize: 11.5, color: 'var(--ink-muted)' }}>
                        {g.kullanici ? 'Kullanıcı' : 'Yerleşik'}
                      </td>
                      <td>
                        {g.kullanici && (
                          <button
                            type="button"
                            onClick={() => turCevirisiSil(g.ingilizce).then(yukle)}
                            title="Sil"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-muted)', padding: 4 }}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {sekme === 'yasakli' && (
            <div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                <input
                  value={yeniYasak}
                  onChange={(e) => setYeniYasak(e.target.value)}
                  placeholder="Hariç tutulacak tür (örn. audiobook)"
                  style={{ ...inputStil, flex: 1 }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (yeniYasak.trim()) {
                      yasakla(yeniYasak);
                      setYeniYasak('');
                    }
                  }}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5,
                    padding: '6px 13px', fontSize: 12.5, fontWeight: 500,
                    background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                    border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                  }}
                >
                  <Plus size={14} /> Ekle
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                {(paket?.yasaklilar ?? []).map((t) => {
                  const silinebilir = (paket?.kullanici_yasaklilar ?? []).includes(t);
                  return (
                    <span
                      key={t}
                      title={silinebilir ? 'Kullanıcı kuralı (silinebilir)' : 'Yerleşik sistem kuralı'}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 6,
                        padding: '4px 10px', borderRadius: 99, fontSize: 12,
                        background: silinebilir ? 'var(--surface-active)' : 'var(--surface-elevated)',
                        border: `1px solid ${silinebilir ? 'var(--brand-accent)' : 'var(--line-subtle)'}`,
                        color: silinebilir ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                      }}
                    >
                      {t}
                      {silinebilir && (
                        <button
                          type="button"
                          onClick={() => yasakliTurSil(t).then(yukle)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--ink-muted)', padding: 0, display: 'flex' }}
                        >
                          <X size={11} />
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const inputStil: React.CSSProperties = {
  padding: '6px 9px',
  borderRadius: 'var(--radius-control)',
  border: '1px solid var(--line-strong)',
  background: 'var(--surface-bg)',
  color: 'var(--ink-primary)',
  fontSize: 12.5,
  outline: 'none',
};

const tabBtn = (aktif: boolean): React.CSSProperties => ({
  padding: '5px 11px',
  borderRadius: 'var(--radius-control)',
  border: `1px solid ${aktif ? 'var(--brand-accent)' : 'transparent'}`,
  background: aktif ? 'var(--surface-active)' : 'transparent',
  color: aktif ? 'var(--brand-accent)' : 'var(--ink-secondary)',
  fontSize: 12,
  fontWeight: aktif ? 600 : 400,
  cursor: 'pointer',
});
