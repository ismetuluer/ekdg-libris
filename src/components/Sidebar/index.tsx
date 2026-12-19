import { useEffect, useState } from 'react';
import {
  Library, BookOpen, CheckCircle2, Star, BarChart3,
  Tablet, Share2, Puzzle, Settings, PanelLeftClose, PanelLeftOpen,
  Compass, Search, Wifi, Bookmark, Plus, X,
} from 'lucide-react';
import { useKitapStore } from '../../stores/kitapStore';
import { useGorunumStore } from '../../stores/gorunumStore';
import { moduleRegistry } from '../../sdk/registry';
import type { SidebarSlotItem } from '../../sdk/types';
import {
  isTauri,
  getSanalKitapliklar,
  sanalKitaplikKaydet,
  sanalKitaplikSil,
  type SanalKitaplik,
  type KitapFiltre,
} from '../../lib/tauri';

function ikonSec(tip: SidebarSlotItem['icon']) {
  switch (tip) {
    case 'stats':    return BarChart3;
    case 'device':   return Tablet;
    case 'share':    return Share2;
    case 'puzzle':   return Puzzle;
    case 'settings': return Settings;
    case 'reading':  return BookOpen;
    case 'star':     return Star;
    case 'compass':  return Compass;
    case 'search':   return Search;
    case 'wifi':     return Wifi;
    default:         return Library;
  }
}

export default function Sidebar() {
  const {
    aktifFiltre, aramaMetni, genelToplamSayi,
    filtreGuncelle, filtreTemizle, sanalFiltreUygula,
  } = useKitapStore();
  const {
    aktifGorunum, oncekiGorunum, sidebarDar,
    gorunumDegistir, sidebarToggle,
  } = useGorunumStore();

  const [modulOgeleri, setModulOgeleri] = useState<SidebarSlotItem[]>(() =>
    moduleRegistry.getSidebarItems(),
  );
  const [sanalKitapliklar, setSanalKitapliklar] = useState<SanalKitaplik[]>([]);
  const [aktifSanalId, setAktifSanalId] = useState<number | null>(null);
  const [yeniSanalAcik, setYeniSanalAcik] = useState(false);
  const [yeniSanalAd, setYeniSanalAd] = useState('');

  const sanalYukle = () => {
    if (!isTauri()) return;
    getSanalKitapliklar().then(setSanalKitapliklar).catch(() => {});
  };

  useEffect(() => {
    sanalYukle();
    return moduleRegistry.subscribe(() => {
      setModulOgeleri(moduleRegistry.getSidebarItems());
    });
  }, []);

  const filtreAktifMi = Object.keys(aktifFiltre).length > 0 || aramaMetni.trim().length > 0;

  const sanalKaydet = async () => {
    const ad = yeniSanalAd.trim();
    if (!ad || !isTauri()) return;
    const paket = JSON.stringify({ filtre: aktifFiltre, arama: aramaMetni });
    try {
      await sanalKitaplikKaydet(ad, paket);
      setYeniSanalAd('');
      setYeniSanalAcik(false);
      sanalYukle();
    } catch {}
  };

  const sanalUygula = (sk: SanalKitaplik) => {
    try {
      const parsed = JSON.parse(sk.filtre_json) as { filtre?: KitapFiltre; arama?: string };
      if (!kutuphaneModunda) gorunumDegistir(oncekiGorunum);
      setAktifSanalId(sk.id);
      sanalFiltreUygula(parsed.filtre ?? {}, parsed.arama ?? '');
    } catch {}
  };

  const sanalKaldir = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    if (!isTauri()) return;
    await sanalKitaplikSil(id).catch(() => {});
    if (aktifSanalId === id) setAktifSanalId(null);
    sanalYukle();
  };

  const kutuphaneModunda =
    aktifGorunum === 'karisik-raf' ||
    aktifGorunum === 'sirtlar' ||
    aktifGorunum === 'kapak-duvari' ||
    aktifGorunum === 'liste';

  const aktifFiltreTipi = (): 'tumu' | 'okunacak' | 'okundu' | 'secki' => {
    if (aktifFiltre.favori === true) return 'secki';
    if (aktifFiltre.okundu === true) return 'okundu';
    if (aktifFiltre.okundu === false) return 'okunacak';
    return 'tumu';
  };

  const kutuphaneSec = (tip: 'tumu' | 'okunacak' | 'okundu' | 'secki') => {
    setAktifSanalId(null);
    if (!kutuphaneModunda) gorunumDegistir(oncekiGorunum);
    if (tip === 'tumu') filtreTemizle();
    if (tip === 'okunacak') filtreGuncelle({ okundu: false, favori: undefined });
    if (tip === 'okundu') filtreGuncelle({ okundu: true, favori: undefined });
    if (tip === 'secki') filtreGuncelle({ favori: true, okundu: undefined });
  };

  const seciliKutuphane = kutuphaneModunda && aktifSanalId === null ? aktifFiltreTipi() : null;

  const satirStili = (aktif: boolean): React.CSSProperties => ({
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: sidebarDar ? 'center' : 'space-between',
    gap: 8,
    padding: sidebarDar ? '8px 0' : '7px 10px',
    border: 'none',
    borderRadius: 'var(--radius-control)',
    background: aktif ? 'var(--surface-active)' : 'transparent',
    color: aktif ? 'var(--brand-accent)' : 'var(--ink-secondary)',
    fontSize: 13,
    fontWeight: aktif ? 600 : 400,
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'background-color 140ms, color 140ms',
  });

  return (
    <aside style={{
      width: sidebarDar ? 56 : 216,
      flexShrink: 0,
      background: 'var(--surface-sidebar)',
      borderRight: '1px solid var(--line-subtle)',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      transition: 'width 160ms cubic-bezier(0.22, 1, 0.36, 1)',
      overflow: 'hidden',
    }}>
      <div style={{ padding: sidebarDar ? '12px 6px' : '12px 10px', overflowY: 'auto', flex: 1 }}>
        {/* Kütüphane grubu */}
        {!sidebarDar && (
          <div style={{ padding: '4px 10px 6px', fontSize: 11.5, fontWeight: 500, color: 'var(--ink-muted)' }}>
            Kütüphane
          </div>
        )}
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <button
            onClick={() => kutuphaneSec('tumu')}
            title="Tüm raflar"
            style={satirStili(seciliKutuphane === 'tumu')}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
              <Library size={15} strokeWidth={1.6} />
              {!sidebarDar && <span>Tüm raflar</span>}
            </span>
            {!sidebarDar && (
              <span className="tabular" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                {genelToplamSayi.toLocaleString('tr-TR')}
              </span>
            )}
          </button>

          <button
            onClick={() => kutuphaneSec('okunacak')}
            title="Okunacaklar"
            style={satirStili(seciliKutuphane === 'okunacak')}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <BookOpen size={15} strokeWidth={1.6} />
              {!sidebarDar && <span>Okunacaklar</span>}
            </span>
          </button>

          <button
            onClick={() => kutuphaneSec('okundu')}
            title="Okunanlar"
            style={satirStili(seciliKutuphane === 'okundu')}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <CheckCircle2 size={15} strokeWidth={1.6} />
              {!sidebarDar && <span>Okunanlar</span>}
            </span>
          </button>

          <button
            onClick={() => kutuphaneSec('secki')}
            title="Seçkiler"
            style={satirStili(seciliKutuphane === 'secki')}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <Star size={15} strokeWidth={1.6} />
              {!sidebarDar && <span>Seçkiler</span>}
            </span>
          </button>
        </nav>

        {/* Sanal kitaplıklar (Kayıtlı filtreler) */}
        {!sidebarDar && (sanalKitapliklar.length > 0 || filtreAktifMi) && (
          <div style={{ marginTop: 18 }}>
            <div style={{
              padding: '4px 10px 6px',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--ink-muted)' }}>
                Sanal kitaplıklar
              </span>
              {filtreAktifMi && (
                <button
                  type="button"
                  onClick={() => setYeniSanalAcik((v) => !v)}
                  title="Mevcut filtre ve aramayı sanal kitaplık olarak kaydet"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 3,
                    padding: '2px 6px', fontSize: 11, fontWeight: 500,
                    background: 'transparent', color: 'var(--brand-accent)',
                    border: '1px solid var(--line-subtle)', borderRadius: 'var(--radius-control)',
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={11} /> Kaydet
                </button>
              )}
            </div>

            {yeniSanalAcik && (
              <div style={{ padding: '0 8px 8px', display: 'flex', gap: 4 }}>
                <input
                  value={yeniSanalAd}
                  onChange={(e) => setYeniSanalAd(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') sanalKaydet();
                    if (e.key === 'Escape') setYeniSanalAcik(false);
                  }}
                  placeholder="Raf adı…"
                  autoFocus
                  style={{
                    flex: 1, minWidth: 0, padding: '4px 7px', fontSize: 12,
                    background: 'var(--surface-elevated)', color: 'var(--ink-primary)',
                    border: '1px solid var(--brand-accent)', borderRadius: 'var(--radius-control)',
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  onClick={sanalKaydet}
                  style={{
                    padding: '4px 8px', fontSize: 11.5, fontWeight: 500,
                    background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                    border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                  }}
                >
                  Ekle
                </button>
              </div>
            )}

            <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {sanalKitapliklar.map((sk) => {
                const aktif = kutuphaneModunda && aktifSanalId === sk.id;
                return (
                  <button
                    key={sk.id}
                    type="button"
                    onClick={() => sanalUygula(sk)}
                    title={sk.ad}
                    style={satirStili(aktif)}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                      <Bookmark size={14} strokeWidth={1.6} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {sk.ad}
                      </span>
                    </span>
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => sanalKaldir(e, sk.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          sanalKaldir(e as unknown as React.MouseEvent, sk.id);
                        }
                      }}
                      title="Sanal kitaplığı sil"
                      style={{
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                        padding: 2, color: 'var(--ink-muted)', opacity: 0.7,
                      }}
                    >
                      <X size={12} />
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        )}

        {/* Modüller grubu (SDK Yuvası) */}
        {modulOgeleri.length > 0 && (
          <div style={{ marginTop: 22 }}>
            {!sidebarDar && (
              <div style={{ padding: '4px 10px 6px', fontSize: 11.5, fontWeight: 500, color: 'var(--ink-muted)' }}>
                Modüller
              </div>
            )}
            <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {modulOgeleri.map((oge) => {
                const hedef = `modul:${oge.id}` as const;
                const aktif = aktifGorunum === hedef;
                const Icon = ikonSec(oge.icon);
                return (
                  <button
                    key={oge.id}
                    onClick={() => gorunumDegistir(hedef)}
                    title={oge.label}
                    style={satirStili(aktif)}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                      <Icon size={15} strokeWidth={1.6} />
                      {!sidebarDar && (
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {oge.label}
                        </span>
                      )}
                    </span>
                    {!sidebarDar && oge.bagli && (
                      <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--status-ok)', flexShrink: 0 }} />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        )}
      </div>

      {/* Alt Sistem Bağlantıları */}
      <div style={{
        padding: sidebarDar ? '10px 6px' : '10px',
        borderTop: '1px solid var(--line-subtle)',
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
      }}>
        <button
          onClick={() => gorunumDegistir('eklentiler')}
          title="Eklentiler ve temalar"
          style={satirStili(aktifGorunum === 'eklentiler')}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Puzzle size={15} strokeWidth={1.6} />
            {!sidebarDar && <span>Eklentiler ve temalar</span>}
          </span>
        </button>

        <button
          onClick={() => gorunumDegistir('ayarlar')}
          title="Ayarlar"
          style={satirStili(aktifGorunum === 'ayarlar')}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Settings size={15} strokeWidth={1.6} />
            {!sidebarDar && <span>Ayarlar</span>}
          </span>
        </button>

        <button
          onClick={sidebarToggle}
          title={sidebarDar ? 'Menüyü genişlet' : 'Menüyü daralt'}
          style={{
            ...satirStili(false),
            marginTop: 4,
            color: 'var(--ink-muted)',
            fontSize: 12,
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            {sidebarDar ? <PanelLeftOpen size={15} strokeWidth={1.6} /> : <PanelLeftClose size={15} strokeWidth={1.6} />}
            {!sidebarDar && <span>Menüyü daralt</span>}
          </span>
        </button>
      </div>
    </aside>
  );
}
