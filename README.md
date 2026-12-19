# EKDG Libris

Yerel öncelikli, modüler masaüstü e-kitap kitaplığı, meta veri yöneticisi ve okuma platformu.

**Rust + Tauri 2 + SQLite + React 19 + TypeScript** ile geliştirilmiştir. İnternet zorunluluğu olmadan tüm kütüphaneni bilgisayarında tutar; EPUB, PDF ve matbu kitaplarını tek bir yerel katalogda birleştirir. Kurulumsuz tek dosya taşınabilir sürüm (`EKDG-Libris-Portable.exe`), Windows Setup (`.exe`) ve kurumsal `.msi` paketi olarak dağıtılır.

---

## Ekran Görüntüleri

### 2.5D Karışık Kitaplık Rafı ve Sağ İnceleme Paneli (Açık Arşiv Teması)
Sayfa sayısına göre gerçekçi sırt kalınlıkları, yüzü dönük kapaklar, yatay kitap yığınları, tek tıkla kütüphane görünümü değiştiren kayan mercek ve sağda açıklamalar, künye, düzenleme ile paylaşım paneli.

<p align="center">
  <img src="docs/screenshots/01-karisik-raf.svg" alt="EKDG Libris - 2.5D Karışık Raf ve İnceleme Paneli" width="100%" />
</p>

### Kapak Duvarı, Çoklu Biçim Birleştirme ve Koyu Tema
Aynı yayınevine ait EPUB, PDF ve Matbu kopyalar tek kartta birleştirilir; alt çubuktaki yakınlaştırma ve `Ctrl + Fare Tekerleği` ile kart boyutları akıcı biçimde ölçeklenir.

<p align="center">
  <img src="docs/screenshots/02-kapak-duvari-koyu.svg" alt="EKDG Libris - Kapak Duvarı ve Koyu Tema" width="100%" />
</p>

### Yerleşik EPUB Okuyucu
İçindekiler listesi, Açık / Sepya / Koyu okuma temaları, yazı tipi ve boyutu ayarları, klavye ile bölüm geçişi ve kaldığın yeri otomatik kaydetme.

<p align="center">
  <img src="docs/screenshots/03-epub-okuyucu.svg" alt="EKDG Libris - Yerleşik EPUB Okuyucu" width="100%" />
</p>

### Okuma Atlası ve Yıllık Okuma Hedefi
Yayın yılı dağılımı, biçim oranları, tür sıralaması, öne çıkan yazarlar, yıllık okuma hedefi takibi ve Goodreads CSV içe aktarımı.

<p align="center">
  <img src="docs/screenshots/04-istatistik-atlas.svg" alt="EKDG Libris - Okuma Atlası İstatistikleri" width="100%" />
</p>

### Yazar/Seri Gezgini, Kitap İçi Tam Metin Arama ve Yerel Wi-Fi / OPDS Sunucusu
Yazar, seri, yayınevi ve tür bazlı kişisel notlar; tüm EPUB bölümleri ile PDF sayfaları içinde tam metin arama; aynı ev ağındaki telefon, tablet ve e-okuyucular için PIN korumalı web kataloğu ve OPDS 1.2 sunucusu.

<p align="center">
  <img src="docs/screenshots/05-gezgin-ve-yerel-ag.svg" alt="EKDG Libris - Gezgin, Kitap İçi Arama ve Yerel Ağ Sunucusu" width="100%" />
</p>

---

## Öne Çıkan Özellikler

- **Dört Sanallaştırılmış Kitaplık Görünümü:** 2.5D Karışık raf, Sırtlar, Kapak duvarı ve özelleştirilebilir Tablo.
- **Akıllı Çoklu Biçim Birleştirme:** Aynı kitabın EPUB, PDF ve Matbu kopyalarını tek eserde gruplar; farklı yayınevlerini ayrı tutar ve olası eşleşmeler için öneri sunar.
- **9 Meta Veri ve 6 Kapak Kaynağı:** Dosyadan birincil kapak çıkarma, çevrimiçi Türkçe ve uluslararası kaynaklardan otomatik zenginleştirme, doğrudan URL ile veri çekme, görsel kapak seçici, aranabilir Türkçe tür çeviri sözlüğü ve isteğe bağlı Yapay Zeka API yedeği.
- **Sanal Kitaplıklar ve Gezgin:** Sık kullandığın arama ve filtreleri sanal kitaplık olarak sol menüye sabitle; yazar, seri, yayınevi ve tür bazında kişisel notlar tut.
- **Yerleşik EPUB Okuyucu ve Kitap İçi Arama:** Tüm EPUB ve PDF dosyalarının metin içeriğinde Türkçe harf uyumlu arama yap, eşleşen bölüme doğrudan yerleşik okuyucuda atla.
- **Yerel Wi-Fi Web Kataloğu ve OPDS 1.2:** Aynı ağdaki telefon, tablet, Kobo veya KOReader cihazından kitaplığını tarayıp kablosuz indir.
- **Dosya Stüdyosu ve Calibre Uyumluluğu:** Sürükle-bırak kitap ekleme, yedekli atomik EPUB ve PDF meta yazma, eksik meta raporu ve tamamlama sihirbazı, yalnızca sahip olunan kitaplarla eşleşen CSV meta paylaşımı, Calibre `metadata.db` içe/dışa aktarımı.
- **Paylaşım ve E-Okuyucu Köprüleri:** Telegram, Forum HTML (canlı önizleme) ve BBCode kartları; USB ile takılı Kobo ve Kindle cihazlarını canlı algılama, alıntı okuma ve Send-to-Kindle desteği.
- **Uygulama İçi Otomatik Güncelleme:** GitHub Releases üzerinden yeni sürümü sessizce denetler; tek tıkla arka planda indirir, SHA-256 ile doğrular, kurar ve uygulamayı otomatik yeniden başlatır.
- **Özgür Görünüm ve Davranış Ayarları:** Canlı renk paleti üretici, WCAG kontrast denetimi, yapısal tema paketleri, kayan mercek ve yaylı mikro animasyonlar.

---

## İndirme ve Kurulum

En güncel Windows sürümlerini bu deponun **Releases** bölümünden indirebilirsin:

| Paket | Açıklama |
| --- | --- |
| `EKDG-Libris-Portable.exe` | Kurulum gerektirmez, tek dosya çalışır ve uygulama içi otomatik güncellenir |
| `EKDG Libris_1.0.0_x64-setup.exe` | Standart Windows kurulum sihirbazı |
| `EKDG Libris_1.0.0_x64_en-US.msi` | Kurumsal Windows MSI kurulum paketi |
| `EKDG-Libris-portable-win64.zip` | USB bellek için `portable.flag` ve yerel `data` klasörü içeren hazır paket |

Tüm kütüphane veritabanı, kapaklar, ayarlar ve kişisel notlar `%APPDATA%\EKDG-Kitaplık\data` içinde saklanır; güncellemelerde veri kaybı yaşanmaz.

---

## Kaynak Koddan Derleme

Gereksinimler: **Node.js 22+**, **Rust (stable)** ve Windows üzerinde **Visual Studio C++ Build Tools**.

```powershell
npm ci
npm run tauri dev
```

Üretim derlemesi ve testler:

```powershell
npm run build
cd src-tauri
cargo test
```

Yeni sürüm yayınlamak için sürüm etiketi oluşturup göndermek yeterlidir; GitHub Actions otomatik olarak testleri çalıştırır, Windows Setup, MSI ve Portable paketlerini derler ve SHA-256 doğrulama dosyalarıyla birlikte Releases sayfasına ekler:

```powershell
git tag v1.0.0
git push origin v1.0.0
```
