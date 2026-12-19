import { useState, useEffect, useRef } from 'react';
import { Check, Download, Upload, RotateCcw } from 'lucide-react';
import EkdgLogo from '../Logo/EkdgLogo';
import {
  useGorunumStore,
  type RenkModu,
  type RozetPozisyonu,
  type SirtEtiketModu,
} from '../../stores/gorunumStore';
import {
  RENK_TOKENLARI,
  VARSAYILAN_PALET,
  fontUygula,
  hexToHsl,
  hslToHex,
  kontrastOrani,
  onerilenTokenlar,
  renkModuCoz,
  tonSkalasiUret,
  type PaletAyarlari,
  type RenkTokenId,
} from '../../theme/themeEngine';
import { getSetting, setSetting, getSistemFontlari, isTauri } from '../../lib/tauri';

const HIZLI_RENKLER = [
  '#9A462A',
  '#1F5C48',
  '#2F6FD6',
  '#6E56CF',
  '#B86B19',
  '#C43C6E',
  '#525868',
];

const BOYUT_KADEMELERI = [
  { label: 'Küçük',     px: 12 },
  { label: 'Normal',    px: 14 },
  { label: 'Büyük',     px: 15 },
  { label: 'Çok büyük', px: 17 },
];

export default function GorunumStudyosu() {
  const {
    renkModu, renkModuSec,
    palet, paletGuncelle,
    sirtEtiketModu, sirtEtiketModuSec,
    kartGenislik, kartGenislikGuncelle,
    rozetPozisyonu, rozetPozisyonuGuncelle,
  } = useGorunumStore();

  const [fontUI, setFontUI] = useState('system');
  const [fontBoyut, setFontBoyut] = useState(14);
  const [fontlar, setFontlar] = useState<string[]>(['system', 'Segoe UI', 'Georgia']);
  const [hexGiris, setHexGiris] = useState(palet.anaRenk);
  const dosyaInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHexGiris(palet.anaRenk);
  }, [palet.anaRenk]);

  useEffect(() => {
    if (!isTauri()) return;
    getSetting('font_ui').then((v) => v && setFontUI(v));
    getSetting('font_boyut').then((v) => v && setFontBoyut(Number(v)));
    getSistemFontlari().then(setFontlar).catch(() => {});
  }, []);

  const koyuMu = renkModuCoz(renkModu) === 'dark';
  const [ton, doygunluk, aciklik] = hexToHsl(palet.anaRenk);
  const skala = tonSkalasiUret(palet.anaRenk);
  const onerilen = onerilenTokenlar(palet.anaRenk, koyuMu);

  const etkinToken = (id: RenkTokenId): string => palet.ozelRenkler[id] || onerilen[id];

  const handleFontSec = (f: string) => {
    setFontUI(f);
    setSetting('font_ui', f).catch(() => {});
    fontUygula(f, fontBoyut);
  };

  const handleBoyutSec = (px: number) => {
    setFontBoyut(px);
    setSetting('font_boyut', String(px)).catch(() => {});
    fontUygula(fontUI, px);
  };

  const anaRenkDegistir = (hex: string) => {
    if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) return;
    paletGuncelle({
      mod: 'ozel',
      anaRenk: hex.toUpperCase(),
      ozelRenkler: {},
    });
  };

  const tonDegistir = (yeniTon: number) => {
    const yeniHex = hslToHex(yeniTon, Math.max(24, doygunluk), Math.max(30, Math.min(58, aciklik)));
    anaRenkDegistir(yeniHex);
  };

  const tokenDegistir = (id: RenkTokenId, hex: string) => {
    paletGuncelle({
      ...palet,
      mod: 'ozel',
      ozelRenkler: { ...palet.ozelRenkler, [id]: hex.toUpperCase() },
    });
  };

  const paletDisaAktar = () => {
    const blob = new Blob([JSON.stringify(palet, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ekdg-libris-palet.ekdg-palet';
    a.click();
    URL.revokeObjectURL(url);
  };

  const paletIceAktar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      const parsed = JSON.parse(txt) as Partial<PaletAyarlari>;
      paletGuncelle({
        ...VARSAYILAN_PALET,
        ...parsed,
        mod: 'ozel',
      });
    }).catch(() => {});
    e.target.value = '';
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 276px', gap: 24, alignItems: 'start' }}>
      {/* Sol: Kontroller */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div>
          <h2 className="display-font" style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 600 }}>
            Görünüm
          </h2>
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            Renk, yazı boyutu ve kitap sırtı düzenini dilediğin gibi ayarla.
          </div>
        </div>

        {/* Uygulama modu ve Yazı boyutu */}
        <div style={kartStil}>
          <div style={satirStil}>
            <div>
              <div style={satirBaslik}>Uygulama modu</div>
              <div style={satirAlt}>Sistem seçiliyken Windows ayarına uyar.</div>
            </div>
            <div style={segWrap}>
              {([
                { id: 'sistem', label: 'Sistem' },
                { id: 'light',  label: 'Açık'   },
                { id: 'dark',   label: 'Koyu'   },
              ] as { id: RenkModu; label: string }[]).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => renkModuSec(m.id)}
                  style={segBtn(renkModu === m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div style={satirStil}>
            <div>
              <div style={satirBaslik}>Yazı boyutu</div>
              <div style={satirAlt}>Arayüz metin ölçeği.</div>
            </div>
            <div style={segWrap}>
              {BOYUT_KADEMELERI.map((k) => (
                <button
                  key={k.px}
                  type="button"
                  onClick={() => handleBoyutSec(k.px)}
                  style={segBtn(fontBoyut === k.px)}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ ...satirStil, borderBottom: 'none' }}>
            <div>
              <div style={satirBaslik}>Arayüz yazı tipi</div>
            </div>
            <select
              value={fontUI}
              onChange={(e) => handleFontSec(e.target.value)}
              style={selectStil}
            >
              {fontlar.map((f) => (
                <option key={f} value={f}>{f === 'system' ? 'Sistem varsayılanı' : f}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Raf ve kapak ayarları */}
        <div style={kartStil}>
          <div style={satirStil}>
            <div>
              <div style={satirBaslik}>Sırt etiketi</div>
              <div style={satirAlt}>Kitap sırtlarında görünecek metin.</div>
            </div>
            <div style={segWrap}>
              {([
                { id: 'baslik',       label: 'Kitap adı'      },
                { id: 'baslik-yazar', label: 'Kitap ve yazar' },
                { id: 'yazar',        label: 'Yalnızca yazar' },
              ] as { id: SirtEtiketModu; label: string }[]).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => sirtEtiketModuSec(s.id)}
                  style={segBtn(sirtEtiketModu === s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div style={satirStil}>
            <div>
              <div style={satirBaslik}>Kapak kartı genişliği</div>
              <div style={satirAlt}>{kartGenislik}px</div>
            </div>
            <input
              type="range"
              min={120}
              max={240}
              value={kartGenislik}
              onChange={(e) => kartGenislikGuncelle(Number(e.target.value))}
              style={{ accentColor: 'var(--brand-accent)', width: 170 }}
            />
          </div>

          <div style={{ ...satirStil, borderBottom: 'none' }}>
            <div>
              <div style={satirBaslik}>Biçim rozeti konumu</div>
            </div>
            <select
              value={rozetPozisyonu}
              onChange={(e) => rozetPozisyonuGuncelle(e.target.value as RozetPozisyonu)}
              style={selectStil}
            >
              <option value="sol-ust">Sol üst</option>
              <option value="sag-ust">Sağ üst</option>
              <option value="sol-alt">Sol alt</option>
              <option value="sag-alt">Sağ alt</option>
            </select>
          </div>
        </div>

        {/* Renk paleti (Meetin tarzı) */}
        <div style={{ ...kartStil, padding: 16 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)', marginBottom: 10 }}>
            Renk paleti
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
            <button
              type="button"
              onClick={() => paletGuncelle({ ...palet, mod: 'tema' })}
              style={modKartStil(palet.mod === 'tema')}
            >
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-primary)' }}>
                Temayla uyumlu
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                Aktif yapısal temanın varsayılan renkleri
              </div>
            </button>

            <button
              type="button"
              onClick={() => paletGuncelle({ ...palet, mod: 'ozel' })}
              style={modKartStil(palet.mod === 'ozel')}
            >
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-primary)' }}>
                Ana renk seç
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                Diğer renkler buna göre önerilir
              </div>
            </button>
          </div>

          {/* Hızlı renkler + Hex girişi */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {HIZLI_RENKLER.map((hex) => {
                const secili = palet.mod === 'ozel' && palet.anaRenk.toUpperCase() === hex;
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => anaRenkDegistir(hex)}
                    title={hex}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      background: hex,
                      border: secili ? '2px solid var(--ink-primary)' : '1px solid var(--line-strong)',
                      boxShadow: secili ? '0 0 0 2px var(--surface-inspector)' : 'none',
                      cursor: 'pointer',
                    }}
                  />
                );
              })}
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <input
                type="color"
                value={palet.anaRenk}
                onChange={(e) => anaRenkDegistir(e.target.value)}
                style={{ width: 26, height: 26, padding: 0, border: '1px solid var(--line-strong)', borderRadius: 5, background: 'none', cursor: 'pointer' }}
              />
              <input
                value={hexGiris}
                onChange={(e) => {
                  const v = e.target.value;
                  setHexGiris(v);
                  if (/^#[0-9A-Fa-f]{6}$/.test(v)) anaRenkDegistir(v);
                }}
                style={{
                  width: 84,
                  padding: '4px 8px',
                  fontSize: 12,
                  fontFamily: 'var(--font-mono)',
                  background: 'var(--surface-bg)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--line-strong)',
                  borderRadius: 'var(--radius-control)',
                }}
              />
            </div>
          </div>

          {/* Ton kaydırıcısı */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)', width: 32 }}>Ton</span>
            <input
              type="range"
              min={0}
              max={359}
              value={ton}
              onChange={(e) => tonDegistir(Number(e.target.value))}
              style={{
                flex: 1,
                height: 8,
                borderRadius: 99,
                appearance: 'none',
                WebkitAppearance: 'none',
                background: 'linear-gradient(90deg, #ff3b30, #ff9500, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff2d55, #ff3b30)',
                cursor: 'pointer',
              }}
            />
          </div>
        </div>

        {/* Önerilen 50–950 palet */}
        <div style={{ ...kartStil, padding: 14 }}>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-primary)', marginBottom: 8 }}>
            Önerilen palet
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(11, 1fr)', borderRadius: 'var(--radius-control)', overflow: 'hidden', border: '1px solid var(--line-subtle)' }}>
            {skala.map((s) => {
              const koyuYazi = kontrastOrani(s.hex, '#141312') >= 4.5;
              return (
                <button
                  key={s.kademe}
                  type="button"
                  onClick={() => anaRenkDegistir(s.hex)}
                  title={`${s.kademe}: ${s.hex}`}
                  style={{
                    height: 36,
                    border: 'none',
                    background: s.hex,
                    color: koyuYazi ? '#181614' : '#F4EFE8',
                    fontSize: 10,
                    fontVariantNumeric: 'tabular-nums',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'flex-end',
                    justifyContent: 'center',
                    paddingBottom: 4,
                  }}
                >
                  {s.kademe}
                </button>
              );
            })}
          </div>
        </div>

        {/* Gelişmiş: renkleri tek tek düzenle + WCAG kontrast */}
        <div style={{ ...kartStil, overflow: 'hidden' }}>
          <div style={{
            padding: '12px 16px',
            borderBottom: '1px solid var(--line-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
          }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-primary)' }}>
              Gelişmiş: renkleri tek tek düzenle
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button type="button" onClick={paletDisaAktar} style={miniBtn}>
                <Download size={12} /> Dışa aktar
              </button>
              <button type="button" onClick={() => dosyaInputRef.current?.click()} style={miniBtn}>
                <Upload size={12} /> İçe aktar
              </button>
              <input ref={dosyaInputRef} type="file" accept=".ekdg-palet,.json" onChange={paletIceAktar} style={{ display: 'none' }} />
              <button
                type="button"
                onClick={() => paletGuncelle({ ...palet, ozelRenkler: {} })}
                style={miniBtn}
              >
                <RotateCcw size={12} /> Öneriye döndür
              </button>
            </div>
          </div>

          {RENK_TOKENLARI.map((t, idx) => {
            const deger = etkinToken(t.id);
            const zemin = etkinToken(t.zeminId);
            const oran = kontrastOrani(deger, zemin);
            const gecti = oran >= 4.5;
            const orta = oran >= 3.0 && !gecti;
            return (
              <div
                key={t.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '9px 16px',
                  borderTop: idx > 0 ? '1px solid var(--line-subtle)' : 'none',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    type="color"
                    value={deger}
                    onChange={(e) => tokenDegistir(t.id, e.target.value)}
                    style={{
                      width: 22,
                      height: 22,
                      padding: 0,
                      border: '1px solid var(--line-strong)',
                      borderRadius: 4,
                      background: 'none',
                      cursor: 'pointer',
                    }}
                  />
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--ink-primary)' }}>{t.ad}</div>
                    <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{t.aciklama}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 11.5, fontFamily: 'var(--font-mono)', color: 'var(--ink-muted)' }}>
                    {deger}
                  </span>
                  <span
                    className="tabular"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      padding: '2px 7px',
                      borderRadius: 99,
                      fontSize: 11,
                      fontWeight: 600,
                      background: gecti
                        ? 'rgba(47, 122, 77, 0.16)'
                        : orta
                          ? 'rgba(184, 107, 25, 0.16)'
                          : 'rgba(179, 58, 58, 0.16)',
                      color: gecti ? 'var(--status-ok)' : orta ? '#B86B19' : 'var(--status-danger)',
                      minWidth: 56,
                      justifyContent: 'center',
                    }}
                  >
                    {gecti && <Check size={10} strokeWidth={2.4} />}
                    {oran.toFixed(1)}:1
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Sağ: Yapışkan Canlı Önizleme */}
      <aside style={{ position: 'sticky', top: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>Canlı önizleme</div>

        <div style={{
          background: 'var(--surface-inspector)',
          border: '1px solid var(--line-subtle)',
          borderRadius: 'var(--radius-panel)',
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{
              padding: '5px 11px',
              borderRadius: 'var(--radius-control)',
              background: 'var(--brand-accent)',
              color: 'var(--brand-accent-ink)',
              fontSize: 12,
              fontWeight: 500,
            }}>
              + Klasör ekle
            </span>
            <EkdgLogo size={24} />
          </div>

          <div style={{
            padding: '6px 9px',
            borderRadius: 'var(--radius-control)',
            background: 'var(--surface-elevated)',
            border: '1px solid var(--brand-accent)',
            fontSize: 12,
            color: 'var(--ink-primary)',
          }}>
            Suç ve Ceza
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{
              padding: '6px 8px',
              borderRadius: 'var(--radius-control)',
              background: 'var(--surface-active)',
              color: 'var(--brand-accent)',
              fontSize: 12,
              fontWeight: 600,
            }}>
              Tüm raflar · 2.433
            </div>
            <div style={{ padding: '5px 8px', fontSize: 12, color: 'var(--ink-secondary)' }}>
              Okunacaklar
            </div>
            <div style={{ padding: '5px 8px', fontSize: 12, color: 'var(--ink-secondary)' }}>
              Seçkiler
            </div>
          </div>

          <div style={{
            padding: '6px 10px',
            borderRadius: 'var(--radius-control)',
            background: 'rgba(47, 122, 77, 0.14)',
            color: 'var(--status-ok)',
            fontSize: 11.5,
            fontWeight: 500,
          }}>
            Kaydedildi · Hazır
          </div>
        </div>

        <div style={{
          background: 'var(--surface-inspector)',
          border: '1px solid var(--line-subtle)',
          borderRadius: 'var(--radius-panel)',
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{
              padding: '5px 10px',
              borderRadius: 'var(--radius-control)',
              background: 'var(--brand-accent)',
              color: 'var(--brand-accent-ink)',
              fontSize: 11.5,
              fontWeight: 500,
            }}>
              Ana düğme
            </span>
            <span style={{
              padding: '5px 10px',
              borderRadius: 'var(--radius-control)',
              background: 'var(--surface-elevated)',
              border: '1px solid var(--line-subtle)',
              color: 'var(--ink-secondary)',
              fontSize: 11.5,
            }}>
              İkincil
            </span>
          </div>

          {/* Mini raf önizlemesi */}
          <div style={{
            background: 'var(--shelf-wall)',
            border: '1px solid var(--line-subtle)',
            borderRadius: 'var(--radius-control)',
            padding: '10px 10px 0',
          }}>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 64 }}>
              <span style={{ width: 16, height: 54, borderRadius: '2px 2px 0 0', background: '#5B2323' }} />
              <span style={{ width: 22, height: 60, borderRadius: '2px 2px 0 0', background: 'var(--brand-accent)' }} />
              <span style={{ width: 14, height: 48, borderRadius: '2px 2px 0 0', background: '#2E3A2F' }} />
              <span style={{ width: 19, height: 56, borderRadius: '2px 2px 0 0', background: '#274D5C' }} />
            </div>
            <div style={{ height: 8, margin: '0 -10px', background: 'var(--shelf-wood-face)' }} />
          </div>
        </div>
      </aside>
    </div>
  );
}

const kartStil: React.CSSProperties = {
  background: 'var(--surface-inspector)',
  border: '1px solid var(--line-subtle)',
  borderRadius: 'var(--radius-panel)',
};

const satirStil: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 16,
  padding: '12px 16px',
  borderBottom: '1px solid var(--line-subtle)',
};

const satirBaslik: React.CSSProperties = {
  fontSize: 13.5,
  fontWeight: 500,
  color: 'var(--ink-primary)',
};

const satirAlt: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--ink-muted)',
  marginTop: 2,
};

const segWrap: React.CSSProperties = {
  display: 'inline-flex',
  padding: 2,
  background: 'var(--surface-elevated)',
  border: '1px solid var(--line-subtle)',
  borderRadius: 'var(--radius-control)',
  gap: 2,
};

const segBtn = (aktif: boolean): React.CSSProperties => ({
  padding: '4px 10px',
  fontSize: 12,
  fontWeight: aktif ? 600 : 400,
  background: aktif ? 'var(--surface-inspector)' : 'transparent',
  color: aktif ? 'var(--ink-primary)' : 'var(--ink-muted)',
  border: 'none',
  borderRadius: 'calc(var(--radius-control) - 2px)',
  cursor: 'pointer',
  boxShadow: aktif ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
});

const modKartStil = (aktif: boolean): React.CSSProperties => ({
  textAlign: 'left',
  padding: '10px 12px',
  borderRadius: 'var(--radius-control)',
  border: `1.5px solid ${aktif ? 'var(--brand-accent)' : 'var(--line-subtle)'}`,
  background: aktif ? 'var(--surface-active)' : 'var(--surface-elevated)',
  cursor: 'pointer',
});

const selectStil: React.CSSProperties = {
  padding: '5px 9px',
  borderRadius: 'var(--radius-control)',
  background: 'var(--surface-elevated)',
  color: 'var(--ink-primary)',
  border: '1px solid var(--line-strong)',
  fontSize: 12.5,
  cursor: 'pointer',
};

const miniBtn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '4px 9px',
  fontSize: 11.5,
  background: 'var(--surface-elevated)',
  color: 'var(--ink-secondary)',
  border: '1px solid var(--line-subtle)',
  borderRadius: 'var(--radius-control)',
  cursor: 'pointer',
};
