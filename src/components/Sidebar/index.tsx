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
    height: 32,
    display: 'flex',
    alignItems: 'center',
    justifyContent: sidebarDar ? 'center' : 'space-between',
    gap: 8,
    padding: sidebarDar ? 0 : '0 8px',
    border: aktif ? '1px solid var(--line-subtle)' : '1px solid transparent',
    borderRadius: 'var(--radius-control)',
    background: aktif ? 'var(--surface-inspector)' : 'transparent',
    color: aktif ? 'var(--ink-primary)' : 'var(--ink-secondary)',
    fontSize: 13,
    fontWeight: aktif ? 500 : 400,
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'background-color 140ms var(--yay-egri), color 140ms var(--yay-egri)',
  });

  const ikonKutu: React.CSSProperties = {
    width: 16,
    height: 16,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    color: 'var(--ink-muted)',
  };

  return (
    <aside style={{
      width: sidebarDar ? 56 : 240,
      flexShrink: 0,
      background: 'var(--surface-sidebar)',
      borderRight: '1px solid var(--line-subtle)',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      overflow: 'hidden',
    }}>
      <div style={{ padding: sidebarDar ? '16px 8px' : '16px 12px', overflowY: 'auto', flex: 1 }}>
        {/* Kütüphane grubu */}
        {!sidebarDar && (
          <div style={{ padding: '0 8px 8px', fontSize: 12, fontWeight: 400, color: 'var(--ink-muted)' }}>
            Kütüphane
          </div>
        )}
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button
            type="button"
            onClick={() => kutuphaneSec('tumu')}
            title="Tüm raflar"
            style={satirStili(seciliKutuphane === 'tumu')}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <span style={{ ...ikonKutu, color: seciliKutuphane === 'tumu' ? 'var(--ink-primary)' : 'var(--ink-muted)' }}>
                <Library size={16} strokeWidth={1.5} />
              </span>
              {!sidebarDar && <span>Tüm raflar</span>}
            </span>
            {!sidebarDar && (
              <span className="catalog-mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {genelToplamSayi.toLocaleString('tr-TR')}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => kutuphaneSec('okunacak')}
            title="Okunacaklar"
            style={satirStili(seciliKutuphane === 'okunacak')}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ ...ikonKutu, color: seciliKutuphane === 'okunacak' ? 'var(--ink-primary)' : 'var(--ink-muted)' }}>
                <BookOpen size={16} strokeWidth={1.5} />
              </span>
              {!sidebarDar && <span>Okunacaklar</span>}
            </span>
          </button>

          <button
            type="button"
            onClick={() => kutuphaneSec('okundu')}
            title="Okunanlar"
            style={satirStili(seciliKutuphane === 'okundu')}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ ...ikonKutu, color: seciliKutuphane === 'okundu' ? 'var(--ink-primary)' : 'var(--ink-muted)' }}>
                <CheckCircle2 size={16} strokeWidth={1.5} />
              </span>
              {!sidebarDar && <span>Okunanlar</span>}
            </span>
          </button>

          <button
            type="button"
            onClick={() => kutuphaneSec('secki')}
            title="Seçkiler"
            style={satirStili(seciliKutuphane === 'secki')}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ ...ikonKutu, color: seciliKutuphane === 'secki' ? 'var(--ink-primary)' : 'var(--ink-muted)' }}>
                <Star size={16} strokeWidth={1.5} />
              </span>
              {!sidebarDar && <span>Seçkiler</span>}
            </span>
          </button>
        </nav>

        {/* Sanal kitaplıklar */}
        {!sidebarDar && (sanalKitapliklar.length > 0 || filtreAktifMi) && (
          <div style={{ marginTop: 24 }}>
            <div style={{
              padding: '0 8px 8px',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--ink-muted)' }}>
                Sanal kitaplıklar
              </span>
              {filtreAktifMi && (
                <button
                  type="button"
                  onClick={() => setYeniSanalAcik((v) => !v)}
                  title="Mevcut filtreyi sanal kitaplık olarak kaydet"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4,
                    padding: '2px 6px', fontSize: 12, fontWeight: 500,
                    background: 'transparent', color: 'var(--brand-accent)',
                    border: 'none', borderRadius: 'var(--radius-chip)', cursor: 'pointer',
                  }}
                >
                  <Plus size={12} strokeWidth={1.5} /> Kaydet
                </button>
              )}
            </div>

            {yeniSanalAcik && (
              <div style={{ padding: '0 4px 8px', display: 'flex', gap: 4 }}>
                <input
                  value={yeniSanalAd}
                  onChange={(e) => setYeniSanalAd(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') sanalKaydet();
                    if (e.key === 'Escape') setYeniSanalAcik(false);
                  }}
                  placeholder="Raf adı"
                  autoFocus
                  style={{
                    flex: 1, minWidth: 0, height: 32, padding: '0 8px', fontSize: 13,
                    background: 'var(--surface-inspector)', color: 'var(--ink-primary)',
                    border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-control)',
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  onClick={sanalKaydet}
                  style={{
                    height: 32, padding: '0 10px', fontSize: 12, fontWeight: 500,
                    background: 'var(--brand-accent)', color: 'var(--brand-accent-ink)',
                    border: 'none', borderRadius: 'var(--radius-control)', cursor: 'pointer',
                  }}
                >
                  Ekle
                </button>
              </div>
            )}

            <nav style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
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
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <span style={ikonKutu}>
                        <Bookmark size={16} strokeWidth={1.5} />
                      </span>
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
                        padding: 2, color: 'var(--ink-muted)',
                      }}
                    >
                      <X size={14} strokeWidth={1.5} />
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        )}

        {/* Modüller grubu */}
        {modulOgeleri.length > 0 && (
          <div style={{ marginTop: 24 }}>
            {!sidebarDar && (
              <div style={{ padding: '0 8px 8px', fontSize: 12, fontWeight: 400, color: 'var(--ink-muted)' }}>
                Modüller
              </div>
            )}
            <nav style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {modulOgeleri.map((oge) => {
                const hedef = `modul:${oge.id}` as const;
                const aktif = aktifGorunum === hedef;
                const Icon = ikonSec(oge.icon);
                return (
                  <button
                    key={oge.id}
                    type="button"
                    onClick={() => gorunumDegistir(hedef)}
                    title={oge.label}
                    style={satirStili(aktif)}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <span style={{ ...ikonKutu, color: aktif ? 'var(--ink-primary)' : 'var(--ink-muted)' }}>
                        <Icon size={16} strokeWidth={1.5} />
                      </span>
                      {!sidebarDar && (
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {oge.label}
                        </span>
                      )}
                    </span>
                    {!sidebarDar && oge.bagli && (
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--status-ok)', flexShrink: 0 }} />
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
        padding: sidebarDar ? '12px 8px' : '12px',
        borderTop: '1px solid var(--line-subtle)',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
      }}>
        <button
          type="button"
          onClick={() => gorunumDegistir('eklentiler')}
          title="Eklentiler ve temalar"
          style={satirStili(aktifGorunum === 'eklentiler')}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={ikonKutu}>
              <Puzzle size={16} strokeWidth={1.5} />
            </span>
            {!sidebarDar && <span>Eklentiler ve temalar</span>}
          </span>
        </button>

        <button
          type="button"
          onClick={() => gorunumDegistir('ayarlar')}
          title="Ayarlar"
          style={satirStili(aktifGorunum === 'ayarlar')}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={ikonKutu}>
              <Settings size={16} strokeWidth={1.5} />
            </span>
            {!sidebarDar && <span>Ayarlar</span>}
          </span>
        </button>

        <button
          type="button"
          onClick={sidebarToggle}
          title={sidebarDar ? 'Menüyü genişlet' : 'Menüyü daralt'}
          style={{
            ...satirStili(false),
            marginTop: 4,
            color: 'var(--ink-muted)',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={ikonKutu}>
              {sidebarDar ? <PanelLeftOpen size={16} strokeWidth={1.5} /> : <PanelLeftClose size={16} strokeWidth={1.5} />}
            </span>
            {!sidebarDar && <span>Menüyü daralt</span>}
          </span>
        </button>
      </div>
    </aside>
  );
}
