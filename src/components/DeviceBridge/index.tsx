import { useState, useEffect, useMemo } from 'react';
import {
  RefreshCw, Send, Download, BookOpen, Quote, Mail, Check, Search, Usb,
} from 'lucide-react';
import { useKitapStore } from '../../stores/kitapStore';
import {
  isTauri,
  cihazlariTara,
  cihazKitaplariListele,
  cihazaKitapGonder,
  cihazdanKitapAl,
  koboVerileriAl,
  kindleAlintilariAl,
  kindleEpostaGonder,
  getLibraryFolders,
  getSetting,
  setSetting,
  type BagliCihaz,
  type CihazKitabi,
  type KoboVeriPaketi,
  type AlintiKaydi,
} from '../../lib/tauri';

interface Props {
  tip: 'kobo' | 'kindle';
}

type Sekme = 'cihaz' | 'gonder' | 'veriler' | 'eposta';

function boyutMetin(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DeviceBridge({ tip }: Props) {
  const { kitaplar, taramaBaslat } = useKitapStore();
  const ad = tip === 'kobo' ? 'Kobo' : 'Kindle';

  const [sekme, setSekme] = useState<Sekme>('cihaz');
  const [taranıyor, setTaraniyor] = useState(false);
  const [cihaz, setCihaz] = useState<BagliCihaz | null>(null);
  const [cihazKitaplari, setCihazKitaplari] = useState<CihazKitabi[]>([]);
  const [koboVeri, setKoboVeri] = useState<KoboVeriPaketi | null>(null);
  const [kindleAlinti, setKindleAlinti] = useState<AlintiKaydi[]>([]);
  const [mesaj, setMesaj] = useState<string | null>(null);

  // Kütüphaneden gönder seçimi
  const [arama, setArama] = useState('');
  const [seciliIds, setSeciliIds] = useState<number[]>([]);
  const [gonderiliyor, setGonderiliyor] = useState(false);

  // Send-to-Kindle SMTP ayarları
  const [kindleEmail, setKindleEmail] = useState('');
  const [smtpHost, setSmtpHost] = useState('smtp.gmail.com');
  const [smtpPort, setSmtpPort] = useState('465');
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [epostaKitapId, setEpostaKitapId] = useState<number | null>(null);

  const bildir = (m: string) => {
    setMesaj(m);
    setTimeout(() => setMesaj(null), 3200);
  };

  const tara = async () => {
    if (!isTauri()) return;
    setTaraniyor(true);
    try {
      const bulunanlar = await cihazlariTara();
      const hedef = bulunanlar.find((c) => c.tip === tip) ?? null;
      setCihaz(hedef);
      if (hedef) {
        const liste = await cihazKitaplariListele(hedef.surucu, tip);
        setCihazKitaplari(liste);
        if (tip === 'kobo') {
          koboVerileriAl(hedef.surucu).then(setKoboVeri).catch(() => setKoboVeri(null));
        } else {
          kindleAlintilariAl(hedef.surucu).then(setKindleAlinti).catch(() => setKindleAlinti([]));
        }
      } else {
        setCihazKitaplari([]);
        setKoboVeri(null);
        setKindleAlinti([]);
      }
    } finally {
      setTaraniyor(false);
    }
  };

  useEffect(() => {
    tara();
    if (tip === 'kindle' && isTauri()) {
      getSetting('kindle_email').then((v) => v && setKindleEmail(v));
      getSetting('kindle_smtp_host').then((v) => v && setSmtpHost(v));
      getSetting('kindle_smtp_port').then((v) => v && setSmtpPort(v));
      getSetting('kindle_smtp_user').then((v) => v && setSmtpUser(v));
      getSetting('kindle_smtp_pass').then((v) => v && setSmtpPass(v));
    }
  }, [tip]);

  const dosyaliKitaplar = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase('tr-TR');
    return kitaplar
      .filter((k) => Boolean(k.dosyaYolu))
      .filter((k) =>
        !q ||
        k.baslik.toLocaleLowerCase('tr-TR').includes(q) ||
        k.yazar.some((y) => y.toLocaleLowerCase('tr-TR').includes(q)),
      )
      .slice(0, 80);
  }, [kitaplar, arama]);

  const gonder = async () => {
    if (!cihaz || seciliIds.length === 0 || !isTauri()) return;
    setGonderiliyor(true);
    try {
      const sayi = await cihazaKitapGonder(cihaz.surucu, tip, seciliIds);
      setSeciliIds([]);
      bildir(`${sayi} kitap ${ad} cihazına gönderildi`);
      await tara();
    } catch (e) {
      bildir(`Gönderilemedi: ${e}`);
    } finally {
      setGonderiliyor(false);
    }
  };

  const bilgisayaraAl = async (kitap: CihazKitabi) => {
    if (!isTauri()) return;
    const klasorler = await getLibraryFolders();
    let hedef = klasorler[0];
    if (!hedef) {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const sec = await open({ directory: true, multiple: false });
      if (sec && typeof sec === 'string') hedef = sec;
    }
    if (!hedef) return;
    try {
      await cihazdanKitapAl(kitap.dosya_yolu, hedef);
      bildir(`${kitap.ad} kütüphane klasörüne kopyalandı`);
      await taramaBaslat();
    } catch (e) {
      bildir(`Alınamadı: ${e}`);
    }
  };

  const smtpKaydetVeGonder = async () => {
    if (!isTauri()) return;
    await Promise.all([
      setSetting('kindle_email', kindleEmail.trim()),
      setSetting('kindle_smtp_host', smtpHost.trim()),
      setSetting('kindle_smtp_port', smtpPort.trim()),
      setSetting('kindle_smtp_user', smtpUser.trim()),
      setSetting('kindle_smtp_pass', smtpPass),
    ]);
    if (!epostaKitapId) {
      bildir('SMTP ayarları kaydedildi');
      return;
    }
    setGonderiliyor(true);
    try {
      const m = await kindleEpostaGonder(epostaKitapId);
      bildir(m);
    } catch (e) {
      bildir(`E-posta hatası: ${e}`);
    } finally {
      setGonderiliyor(false);
    }
  };

  const alintilar = tip === 'kobo' ? (koboVeri?.alintilar ?? []) : kindleAlinti;

  return (
    <div style={{ padding: '26px 34px', overflowY: 'auto', height: '100%' }}>
      <div style={{ maxWidth: 940 }}>
        {/* Üst durum */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
          <div>
            <h1 className="display-font" style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 600 }}>
              {ad}
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--ink-muted)' }}>
              <span style={{
                width: 8, height: 8, borderRadius: '50%',
                background: cihaz ? 'var(--status-ok)' : 'var(--line-strong)',
              }} />
              {cihaz
                ? `${cihaz.ad} bağlı · ${cihaz.kitap_sayisi} kitap`
                : `USB ile bağlı ${ad} sürücüsü bulunamadı`}
            </div>
          </div>

          <button
            type="button"
            disabled={taranıyor}
            onClick={tara}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '6px 12px', fontSize: 12.5,
              background: 'transparent', color: 'var(--ink-secondary)',
              border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
            }}
          >
            <RefreshCw size={13} className={taranıyor ? 'ekdg-spin' : ''} /> Cihazı tara
          </button>
        </div>

        {mesaj && (
          <div style={{
            marginBottom: 14, padding: '8px 12px', borderRadius: 'var(--radius-control)',
            background: 'var(--surface-active)', color: 'var(--brand-accent)', fontSize: 12.5, fontWeight: 500,
          }}>
            {mesaj}
          </div>
        )}

        {/* Sekmeler */}
        <div style={{
          display: 'inline-flex', padding: 2, borderRadius: 'var(--radius-control)',
          background: 'var(--surface-elevated)', border: '1px solid var(--line-subtle)',
          gap: 2, marginBottom: 18,
        }}>
          <button type="button" onClick={() => setSekme('cihaz')} style={tabBtn(sekme === 'cihaz')}>
            <Usb size={13} /> Cihazdaki kitaplar
          </button>
          <button type="button" onClick={() => setSekme('gonder')} style={tabBtn(sekme === 'gonder')}>
            <Send size={13} /> {ad}'ya gönder
          </button>
          <button type="button" onClick={() => setSekme('veriler')} style={tabBtn(sekme === 'veriler')}>
            <Quote size={13} /> {tip === 'kobo' ? 'Okuma ve alıntılar' : 'Alıntılar'}
          </button>
          {tip === 'kindle' && (
            <button type="button" onClick={() => setSekme('eposta')} style={tabBtn(sekme === 'eposta')}>
              <Mail size={13} /> E-posta ile gönder
            </button>
          )}
        </div>

        {/* 1. Cihazdaki kitaplar */}
        {sekme === 'cihaz' && (
          <div style={panelStil}>
            {!cihaz ? (
              <div style={{ padding: 24, fontSize: 13, color: 'var(--ink-muted)' }}>
                {ad} cihazını USB ile bağlayıp Cihazı tara düğmesine bas.
              </div>
            ) : cihazKitaplari.length === 0 ? (
              <div style={{ padding: 24, fontSize: 13, color: 'var(--ink-muted)' }}>
                Cihazda kitap dosyası bulunamadı.
              </div>
            ) : (
              cihazKitaplari.map((k, idx) => (
                <div
                  key={k.dosya_yolu}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                    padding: '10px 14px', borderTop: idx > 0 ? '1px solid var(--line-subtle)' : 'none',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {k.ad}
                    </div>
                    <div className="tabular" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                      {k.uzanti.toUpperCase()} · {boyutMetin(k.boyut)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => bilgisayaraAl(k)}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                      padding: '5px 10px', fontSize: 12,
                      background: 'transparent', color: 'var(--ink-secondary)',
                      border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                    }}
                  >
                    <Download size={12} /> Kütüphaneye al
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {/* 2. Kütüphaneden cihaza gönder */}
        {sekme === 'gonder' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ position: 'relative', flex: 1, maxWidth: 340 }}>
                <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }} />
                <input
                  value={arama}
                  onChange={(e) => setArama(e.target.value)}
                  placeholder="Gönderilecek kitabı ara"
                  style={{ ...inputStil, width: '100%', paddingLeft: 28 }}
                />
              </div>
              <button
                type="button"
                disabled={!cihaz || seciliIds.length === 0 || gonderiliyor}
                onClick={gonder}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '7px 14px', fontSize: 12.5, fontWeight: 500,
                  background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                  border: 'none', borderRadius: 'var(--radius-control)',
                  cursor: (!cihaz || seciliIds.length === 0) ? 'not-allowed' : 'pointer',
                  opacity: (!cihaz || seciliIds.length === 0) ? 0.5 : 1,
                }}
              >
                <Send size={13} />
                {gonderiliyor ? 'Gönderiliyor…' : `${ad}'ya gönder (${seciliIds.length})`}
              </button>
            </div>

            <div style={panelStil}>
              {dosyaliKitaplar.map((k, idx) => {
                const secili = seciliIds.includes(k.id);
                return (
                  <label
                    key={k.id}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px',
                      borderTop: idx > 0 ? '1px solid var(--line-subtle)' : 'none',
                      cursor: 'pointer', background: secili ? 'var(--surface-active)' : 'transparent',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={secili}
                      onChange={() =>
                        setSeciliIds((p) => (p.includes(k.id) ? p.filter((x) => x !== k.id) : [...p, k.id]))
                      }
                      style={{ accentColor: 'var(--brand-accent)' }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-primary)' }}>{k.baslik}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{k.yazar.join(', ') || 'Yazar yok'}</div>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{k.dosyaTuru.toUpperCase()}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. Okuma verileri ve alıntılar */}
        {sekme === 'veriler' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {tip === 'kobo' && koboVeri && koboVeri.okuma.length > 0 && (
              <div style={panelStil}>
                <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--line-subtle)', fontSize: 13, fontWeight: 600 }}>
                  Kobo okuma ilerlemesi ({koboVeri.okuma.length})
                </div>
                {koboVeri.okuma.map((o, idx) => (
                  <div
                    key={`${o.baslik}-${idx}`}
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                      padding: '9px 14px', borderTop: idx > 0 ? '1px solid var(--line-subtle)' : 'none',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-primary)' }}>{o.baslik}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{o.yazar} · {o.durum}</div>
                    </div>
                    <div className="tabular" style={{ fontSize: 12, color: 'var(--ink-secondary)', flexShrink: 0 }}>
                      %{o.yuzde} · {o.okuma_dk} dk
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={panelStil}>
              <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--line-subtle)', fontSize: 13, fontWeight: 600 }}>
                Alıntılar ({alintilar.length})
              </div>
              {alintilar.length === 0 ? (
                <div style={{ padding: 20, fontSize: 13, color: 'var(--ink-muted)' }}>
                  {cihaz ? 'Cihazda kayıtlı alıntı bulunamadı.' : `Alıntıları okumak için ${ad} cihazını USB ile bağla.`}
                </div>
              ) : (
                alintilar.map((a, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '12px 14px', borderTop: idx > 0 ? '1px solid var(--line-subtle)' : 'none',
                    }}
                  >
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-primary)', marginBottom: 4 }}>
                      {a.kitap}{a.yazar ? ` · ${a.yazar}` : ''}
                    </div>
                    <blockquote
                      className="selectable"
                      style={{
                        margin: '4px 0', paddingLeft: 10,
                        borderLeft: '2px solid var(--brand-accent)',
                        fontSize: 12.5, lineHeight: 1.6, color: 'var(--ink-secondary)',
                      }}
                    >
                      {a.metin}
                    </blockquote>
                    {a.not_ek && (
                      <div className="selectable" style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 4 }}>
                        Not: {a.not_ek}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 4. Send-to-Kindle E-posta */}
        {sekme === 'eposta' && tip === 'kindle' && (
          <div style={{ ...panelStil, padding: 18, maxWidth: 620, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
              Send-to-Kindle e-posta gönderimi
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <div style={lblStil}>Kindle e-posta adresi</div>
                <input value={kindleEmail} onChange={(e) => setKindleEmail(e.target.value)} placeholder="ad@kindle.com" style={{ ...inputStil, width: '100%' }} />
              </div>
              <div>
                <div style={lblStil}>Gönderen e-posta (SMTP kullanıcı)</div>
                <input value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} placeholder="ornek@gmail.com" style={{ ...inputStil, width: '100%' }} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px 1fr', gap: 10 }}>
              <div>
                <div style={lblStil}>SMTP sunucu</div>
                <input value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} style={{ ...inputStil, width: '100%' }} />
              </div>
              <div>
                <div style={lblStil}>Port</div>
                <input value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)} style={{ ...inputStil, width: '100%' }} />
              </div>
              <div>
                <div style={lblStil}>Uygulama parolası</div>
                <input type="password" value={smtpPass} onChange={(e) => setSmtpPass(e.target.value)} style={{ ...inputStil, width: '100%' }} />
              </div>
            </div>

            <div>
              <div style={lblStil}>Gönderilecek kitap (isteğe bağlı)</div>
              <select
                value={epostaKitapId ?? ''}
                onChange={(e) => setEpostaKitapId(e.target.value ? Number(e.target.value) : null)}
                style={{ ...inputStil, width: '100%' }}
              >
                <option value="">Yalnızca ayarları kaydet</option>
                {dosyaliKitaplar.map((k) => (
                  <option key={k.id} value={k.id}>{k.baslik} ({k.dosyaTuru.toUpperCase()})</option>
                ))}
              </select>
            </div>

            <div>
              <button
                type="button"
                disabled={gonderiliyor}
                onClick={smtpKaydetVeGonder}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '7px 15px', fontSize: 12.5, fontWeight: 500,
                  background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                  border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                }}
              >
                {epostaKitapId ? <BookOpen size={13} /> : <Check size={13} />}
                {gonderiliyor ? 'Gönderiliyor…' : epostaKitapId ? 'Kaydet ve gönder' : 'Ayarları kaydet'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const panelStil: React.CSSProperties = {
  background: 'var(--surface-inspector)',
  border: '1px solid var(--line-subtle)',
  borderRadius: 'var(--radius-panel)',
  overflow: 'hidden',
};

const inputStil: React.CSSProperties = {
  padding: '6px 9px',
  fontSize: 12.5,
  background: 'var(--surface-elevated)',
  color: 'var(--ink-primary)',
  border: '1px solid var(--line-strong)',
  borderRadius: 'var(--radius-control)',
  outline: 'none',
};

const lblStil: React.CSSProperties = {
  fontSize: 11.5,
  color: 'var(--ink-muted)',
  marginBottom: 4,
};

const tabBtn = (aktif: boolean): React.CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '5px 11px',
  fontSize: 12.5,
  fontWeight: aktif ? 600 : 400,
  background: aktif ? 'var(--surface-inspector)' : 'transparent',
  color: aktif ? 'var(--ink-primary)' : 'var(--ink-muted)',
  border: 'none',
  borderRadius: 'calc(var(--radius-control) - 2px)',
  cursor: 'pointer',
});
