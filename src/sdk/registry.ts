import { invoke } from '@tauri-apps/api/core';
import { aiTamamla, getHariciEklentiler, isTauri } from '../lib/tauri';
import type {
  BookActionSlot,
  BulkActionSlot,
  EkdgModule,
  InspectorTabSlot,
  ModuleViewSlot,
  SidebarSlotItem,
} from './types';

type Listener = () => void;

class ModuleRegistry {
  private modules = new Map<string, EkdgModule>();
  private listeners = new Set<Listener>();
  private externalLoaded = false;

  register(mod: EkdgModule) {
    this.modules.set(mod.id, { aktif: true, ...mod });
    this.emit();
  }

  unregister(id: string) {
    this.modules.delete(id);
    this.emit();
  }

  setAktif(id: string, aktif: boolean) {
    const m = this.modules.get(id);
    if (!m) return;
    this.modules.set(id, { ...m, aktif });
    this.emit();
  }

  getAll(): EkdgModule[] {
    return Array.from(this.modules.values());
  }

  getActive(): EkdgModule[] {
    return this.getAll().filter((m) => m.aktif !== false);
  }

  getSidebarItems(): SidebarSlotItem[] {
    return this.getActive().flatMap((m) =>
      (m.sidebarItems ?? []).map((item) => ({ ...item, modulId: m.id })),
    );
  }

  getView(viewId: string): ModuleViewSlot | undefined {
    for (const m of this.getActive()) {
      const found = m.views?.find((v) => v.id === viewId);
      if (found) return { ...found, modulId: m.id };
    }
    return undefined;
  }

  getInspectorTabs(): InspectorTabSlot[] {
    return this.getActive().flatMap((m) =>
      (m.inspectorTabs ?? []).map((t) => ({ ...t, modulId: m.id })),
    );
  }

  getBookActions(): BookActionSlot[] {
    return this.getActive().flatMap((m) =>
      (m.bookActions ?? []).map((a) => ({ ...a, modulId: m.id })),
    );
  }

  getBulkActions(): BulkActionSlot[] {
    return this.getActive().flatMap((m) =>
      (m.bulkActions ?? []).map((a) => ({ ...a, modulId: m.id })),
    );
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  /// `data/plugins/` klasöründeki kullanıcı eklentilerini yükler.
  async loadExternalPlugins(): Promise<void> {
    if (this.externalLoaded || !isTauri()) return;
    this.externalLoaded = true;

    // Harici eklentiler için global SDK köprüsü (EKDG Libris SDK + paylaşılan AI servisi)
    (window as unknown as Record<string, unknown>).EKDG = {
      name: 'EKDG Libris',
      version: '1.0.0',
      registerModule: (mod: EkdgModule) => this.register({ ...mod, yerlesik: false }),
      invoke,
      ai: {
        complete: (prompt: string, system?: string) => aiTamamla(prompt, system),
      },
    };

    try {
      const manifestler = await getHariciEklentiler();
      for (const m of manifestler) {
        if (!m.kod) {
          this.register({
            id: m.id,
            ad: m.ad,
            versiyon: m.versiyon,
            yazar: m.yazar ?? 'Topluluk',
            aciklama: m.aciklama ?? 'Giriş dosyası bulunamadı',
            yerlesik: false,
            aktif: false,
          });
          continue;
        }
        try {
          const fn = new Function('EKDG', m.kod);
          fn((window as unknown as Record<string, unknown>).EKDG);
          if (!this.modules.has(m.id)) {
            this.register({
              id: m.id,
              ad: m.ad,
              versiyon: m.versiyon,
              yazar: m.yazar ?? 'Topluluk',
              aciklama: m.aciklama ?? 'Harici eklenti yüklendi',
              yerlesik: false,
            });
          }
        } catch (err) {
          console.error(`Harici eklenti çalıştırılamadı (${m.id}):`, err);
        }
      }
    } catch (err) {
      console.warn('Harici eklentiler okunamadı:', err);
    }
  }
}

export const moduleRegistry = new ModuleRegistry();
