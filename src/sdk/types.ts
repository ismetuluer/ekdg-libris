import type React from 'react';
import type { Kitap, KitapDetay } from '../types/kitap';

export type SidebarGrup = 'kutuphane' | 'moduller';

export interface SidebarSlotItem {
  id:      string;
  modulId: string;
  label:   string;
  grup:    SidebarGrup;
  icon:    'library' | 'reading' | 'star' | 'stats' | 'device' | 'share' | 'puzzle' | 'settings' | 'compass' | 'search' | 'wifi';
  durum?:  string;
  bagli?:  boolean;
}

export interface InspectorTabSlot {
  id:      string;
  modulId: string;
  label:   string;
  render:  (kitap: KitapDetay) => React.ReactNode;
}

export interface BookActionSlot {
  id:      string;
  modulId: string;
  label:   string;
  etiket?: string;
  onRun:   (kitap: Kitap) => void | Promise<void>;
}

export interface BulkActionSlot {
  id:      string;
  modulId: string;
  label:   string;
  etiket?: string;
  onRun:   (kitaplar: Kitap[]) => void | Promise<void>;
}

export interface ModuleViewSlot {
  id:      string;
  modulId: string;
  baslik:  string;
  render:  () => React.ReactNode;
}

export interface EkdgModule {
  id:            string;
  ad:            string;
  versiyon:      string;
  yazar:         string;
  aciklama:      string;
  yerlesik?:     boolean;
  aktif?:        boolean;
  sidebarItems?: Omit<SidebarSlotItem, 'modulId'>[];
  views?:        Omit<ModuleViewSlot, 'modulId'>[];
  inspectorTabs?: Omit<InspectorTabSlot, 'modulId'>[];
  bookActions?:  Omit<BookActionSlot, 'modulId'>[];
  bulkActions?:  Omit<BulkActionSlot, 'modulId'>[];
}
