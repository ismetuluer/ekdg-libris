use anyhow::{Context, Result};
use rusqlite::Connection;

pub struct Migration {
    pub version: u32,
    pub description: &'static str,
    pub sql: &'static str,
}

pub const MIGRATIONS: &[Migration] = &[
    Migration {
        version: 1,
        description: "İlk şema",
        sql: "
            CREATE TABLE IF NOT EXISTS kitaplar (
                id                INTEGER PRIMARY KEY AUTOINCREMENT,
                dosya_yolu        TEXT UNIQUE,
                dosya_turu        TEXT,
                dosya_hash        TEXT,
                baslik            TEXT NOT NULL,
                yazar             TEXT,
                isbn              TEXT,
                isbn13            TEXT,
                yayinevi          TEXT,
                cevirmen          TEXT,
                yayin_tarihi      TEXT,
                sayfa_sayisi      INTEGER,
                dil               TEXT,
                tur               TEXT,
                seri              TEXT,
                seri_no           REAL,
                puan              REAL,
                oy_sayisi         INTEGER,
                aciklama          TEXT,
                kapak_dosya       TEXT,
                ozgun_ad          TEXT,
                kaynak_url        TEXT,
                kaynak_adi        TEXT,
                okundu            INTEGER DEFAULT 0,
                favori            INTEGER DEFAULT 0,
                okunma_tarihi     TEXT,
                notlar            TEXT,
                meta_manuel       INTEGER DEFAULT 0,
                eklenme_tarihi    TEXT DEFAULT (datetime('now')),
                guncelleme_tarihi TEXT
            );

            CREATE TABLE IF NOT EXISTS gruplar (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                ana_kitap_id  INTEGER REFERENCES kitaplar(id) ON DELETE SET NULL,
                ad            TEXT
            );

            CREATE TABLE IF NOT EXISTS grup_uyeligi (
                grup_id   INTEGER REFERENCES gruplar(id) ON DELETE CASCADE,
                kitap_id  INTEGER REFERENCES kitaplar(id) ON DELETE CASCADE,
                PRIMARY KEY (grup_id, kitap_id)
            );

            CREATE TABLE IF NOT EXISTS tur_cevirisi (
                ingilizce  TEXT PRIMARY KEY,
                turkce     TEXT NOT NULL,
                kullanici  INTEGER DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS yasakli_turler (
                tur        TEXT PRIMARY KEY,
                kullanici  INTEGER DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS plugin_durumu (
                plugin_adi TEXT PRIMARY KEY,
                tur        TEXT,
                aktif      INTEGER DEFAULT 1,
                oncelik    INTEGER DEFAULT 50,
                ayarlar    TEXT
            );

            CREATE TABLE IF NOT EXISTS ayarlar (
                anahtar TEXT PRIMARY KEY,
                deger   TEXT
            );

            CREATE TABLE IF NOT EXISTS surumler (
                surum  TEXT PRIMARY KEY,
                tarih  TEXT,
                notlar TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_kitaplar_baslik ON kitaplar(baslik);
            CREATE INDEX IF NOT EXISTS idx_kitaplar_yazar  ON kitaplar(yazar);
            CREATE INDEX IF NOT EXISTS idx_kitaplar_isbn   ON kitaplar(isbn);
        ",
    },
    Migration {
        version: 2,
        description: "EPUB editör kuralları + kaynak kuralları tabloları",
        sql: "
            CREATE TABLE IF NOT EXISTS epub_editor_kurallari (
                css_parca   TEXT PRIMARY KEY,
                duzenleyici TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS kaynak_kurallari (
                dosya_parca TEXT PRIMARY KEY,
                kaynak_adi  TEXT NOT NULL
            );
        ",
    },
    Migration {
        version: 9,
        description: "Kitaplar tablosuna kalite sütunu ekle",
        sql: "
            ALTER TABLE kitaplar ADD COLUMN kalite TEXT;
        ",
    },
    Migration {
        version: 10,
        description: "Kitaplar tablosuna sırt rengi önbellek sütunu ekle",
        sql: "
            ALTER TABLE kitaplar ADD COLUMN sirt_rengi TEXT;
        ",
    },
    Migration {
        version: 11,
        description: "Çoklu biçim eşleme grubu, red tablosu ve dosyadan kapak birincil önceliği",
        sql: "
            CREATE TABLE IF NOT EXISTS esleme_red (
                kitap_a INTEGER NOT NULL,
                kitap_b INTEGER NOT NULL,
                PRIMARY KEY (kitap_a, kitap_b)
            );
            UPDATE plugin_durumu SET oncelik = 5 WHERE plugin_adi = 'cover_file';
        ",
    },
    Migration {
        version: 12,
        description: "100k+ ölçek için indeksler, FTS5 tam metin arama ve okuma hedefleri tablosu",
        sql: "
            CREATE INDEX IF NOT EXISTS idx_kitaplar_baslik ON kitaplar(baslik COLLATE NOCASE);
            CREATE INDEX IF NOT EXISTS idx_kitaplar_yazar ON kitaplar(yazar COLLATE NOCASE);
            CREATE INDEX IF NOT EXISTS idx_kitaplar_yayinevi ON kitaplar(yayinevi COLLATE NOCASE);
            CREATE INDEX IF NOT EXISTS idx_kitaplar_dosya_turu ON kitaplar(dosya_turu);
            CREATE INDEX IF NOT EXISTS idx_kitaplar_eklenme ON kitaplar(eklenme_tarihi DESC);
            CREATE INDEX IF NOT EXISTS idx_kitaplar_okundu ON kitaplar(okundu);
            CREATE INDEX IF NOT EXISTS idx_kitaplar_esleme ON kitaplar(esleme_grubu);

            CREATE TABLE IF NOT EXISTS okuma_hedefleri (
                yil               INTEGER PRIMARY KEY,
                hedef_kitap       INTEGER NOT NULL DEFAULT 24,
                guncelleme_tarihi TEXT DEFAULT (datetime('now'))
            );

            CREATE VIRTUAL TABLE IF NOT EXISTS kitaplar_fts USING fts5(
                baslik,
                yazar,
                yayinevi,
                tur,
                isbn,
                content='kitaplar',
                content_rowid='id'
            );

            CREATE TRIGGER IF NOT EXISTS kitaplar_fts_ai AFTER INSERT ON kitaplar BEGIN
                INSERT INTO kitaplar_fts(rowid, baslik, yazar, yayinevi, tur, isbn)
                VALUES (new.id, COALESCE(new.baslik,''), COALESCE(new.yazar,''), COALESCE(new.yayinevi,''), COALESCE(new.tur,''), COALESCE(new.isbn,''));
            END;

            CREATE TRIGGER IF NOT EXISTS kitaplar_fts_ad AFTER DELETE ON kitaplar BEGIN
                INSERT INTO kitaplar_fts(kitaplar_fts, rowid, baslik, yazar, yayinevi, tur, isbn)
                VALUES ('delete', old.id, COALESCE(old.baslik,''), COALESCE(old.yazar,''), COALESCE(old.yayinevi,''), COALESCE(old.tur,''), COALESCE(old.isbn,''));
            END;

            CREATE TRIGGER IF NOT EXISTS kitaplar_fts_au AFTER UPDATE ON kitaplar BEGIN
                INSERT INTO kitaplar_fts(kitaplar_fts, rowid, baslik, yazar, yayinevi, tur, isbn)
                VALUES ('delete', old.id, COALESCE(old.baslik,''), COALESCE(old.yazar,''), COALESCE(old.yayinevi,''), COALESCE(old.tur,''), COALESCE(old.isbn,''));
                INSERT INTO kitaplar_fts(rowid, baslik, yazar, yayinevi, tur, isbn)
                VALUES (new.id, COALESCE(new.baslik,''), COALESCE(new.yazar,''), COALESCE(new.yayinevi,''), COALESCE(new.tur,''), COALESCE(new.isbn,''));
            END;

            INSERT INTO kitaplar_fts(kitaplar_fts) VALUES ('rebuild');
        ",
    },
    Migration {
        version: 13,
        description: "v2: Sanal kitaplıklar, yazar/seri/yayınevi notları ve EPUB okuma konumu",
        sql: "
            CREATE TABLE IF NOT EXISTS sanal_kitapliklar (
                id               INTEGER PRIMARY KEY AUTOINCREMENT,
                ad               TEXT NOT NULL UNIQUE,
                filtre_json      TEXT NOT NULL,
                olusturma_tarihi TEXT DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS varlik_notlari (
                tur               TEXT NOT NULL,
                ad                TEXT NOT NULL,
                not_metni         TEXT NOT NULL,
                guncelleme_tarihi TEXT DEFAULT (datetime('now')),
                PRIMARY KEY (tur, ad)
            );

            CREATE TABLE IF NOT EXISTS okuma_konumu (
                kitap_id          INTEGER PRIMARY KEY REFERENCES kitaplar(id) ON DELETE CASCADE,
                bolum_indeks      INTEGER NOT NULL DEFAULT 0,
                kaydirma_orani    REAL NOT NULL DEFAULT 0.0,
                guncelleme_tarihi TEXT DEFAULT (datetime('now'))
            );
        ",
    },
];

fn current_version(conn: &Connection) -> Result<u32> {
    let v: u32 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
    Ok(v)
}

fn set_version(conn: &Connection, version: u32) -> Result<()> {
    // PRAGMA user_version parametrik bağlanamaz; format! kullanmak zorundayız.
    conn.execute_batch(&format!("PRAGMA user_version = {version};"))?;
    Ok(())
}

fn has_column(conn: &Connection, table: &str, col: &str) -> Result<bool> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let cols: Vec<String> = stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .filter_map(|r| r.ok())
        .collect();
    Ok(cols.iter().any(|c| c == col))
}

/// Eksik migrasyonları sırayla çalıştırır. Her biri kendi transaction'ında.
pub fn run_migrations(conn: &mut Connection) -> Result<()> {
    let current = current_version(conn)?;
    log::info!("Mevcut şema versiyonu: {current}");

    let pending: Vec<&Migration> = MIGRATIONS
        .iter()
        .filter(|m| m.version > current)
        .collect();

    if pending.is_empty() {
        log::info!("Migrasyon gerekmiyor.");
        return Ok(());
    }

    for m in pending {
        log::info!(
            "Migrasyon uygulanıyor: v{} — {}",
            m.version,
            m.description
        );

        // v9 / v10 sütunları daha önce eklendiyse tekrar ALTER TABLE çalıştırma
        if m.version == 9 && has_column(conn, "kitaplar", "kalite")? {
            set_version(conn, m.version)?;
            continue;
        }
        if m.version == 10 && has_column(conn, "kitaplar", "sirt_rengi")? {
            set_version(conn, m.version)?;
            continue;
        }
        if m.version == 11 && !has_column(conn, "kitaplar", "esleme_grubu")? {
            conn.execute_batch("ALTER TABLE kitaplar ADD COLUMN esleme_grubu TEXT;")?;
        }

        let tx = conn.transaction().context("transaction başlatılamadı")?;
        tx.execute_batch(m.sql)
            .with_context(|| format!("migrasyon v{} başarısız: {}", m.version, m.description))?;
        tx.commit().context("transaction commit başarısız")?;

        // user_version transaction dışında güncellenmeli (SQLite kısıtı)
        set_version(conn, m.version)?;

        // Son migrasyon tarihini ayarlar tablosuna kaydet
        conn.execute(
            "INSERT INTO ayarlar (anahtar, deger) VALUES ('last_migration_date', datetime('now'))
             ON CONFLICT(anahtar) DO UPDATE SET deger = excluded.deger",
            [],
        )?;

        log::info!("Migrasyon v{} tamamlandı.", m.version);
    }

    Ok(())
}
