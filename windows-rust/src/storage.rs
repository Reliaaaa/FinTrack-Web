//! Penyimpanan SQLite. Seluruh state keuangan disimpan sebagai satu baris JSON
//! di tabel `finance_state` dengan kolom `revision` untuk optimistic lock.

use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, TransactionBehavior};

use crate::model::{
    migrate_v2_gold, validate, FinanceData, Wallet, WalletKind, MAX_ATTACHMENT_BYTES,
    MAX_BACKUP_BYTES, MAX_CORE_DATA_BYTES, MAX_TOTAL_ATTACHMENT_BYTES,
};

/// Core JSON cap, excluding binary receipt BLOBs.
pub const MAX_DATA_BYTES: usize = MAX_CORE_DATA_BYTES;

const APP_DIR: &str = "app.fintrack.codex.demo.v4";
const DB_FILE: &str = "fintrack.sqlite3";

/// Path default: `<data_local_dir>/app.fintrack.codex.demo.v4/fintrack.sqlite3`.
pub fn default_db_path() -> Result<PathBuf, String> {
    let base = dirs::data_local_dir().ok_or("Folder data lokal tidak ditemukan.")?;
    Ok(base.join(APP_DIR).join(DB_FILE))
}

/// A stable per-account path inside the v4 application directory. The identifier is hex encoded
/// so account data can never escape the dedicated folder through path separators.
pub fn account_db_path(account_id: &str) -> Result<PathBuf, String> {
    let base = dirs::data_local_dir().ok_or("Folder data lokal tidak ditemukan.")?;
    account_db_path_under(&base.join(APP_DIR), account_id)
}

pub fn account_db_path_under(base: &Path, account_id: &str) -> Result<PathBuf, String> {
    if account_id.is_empty() || account_id.len() > 512 {
        return Err("Identitas akun tidak valid.".into());
    }
    let id: String = account_id
        .as_bytes()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    Ok(base.join("accounts").join(format!("{id}.sqlite3")))
}

/// Data awal: satu dompet "Tunai" bertipe cash dengan saldo 0.
pub fn initial_data() -> FinanceData {
    FinanceData {
        wallets: vec![Wallet {
            id: "wallet-cash-default".into(),
            name: "Tunai".into(),
            kind: WalletKind::Cash,
            opening_balance: 0,
            color: "#22c55e".into(),
            archived: false,
            web_archived_present: false,
            preferred_wallet_id: None,
            goal: None,
            investment_asset: None,
            opening_gold_micros: 0,
            gold_quote_per_gram: None,
            gold_cost_per_gram: None,
        }],
        entries: Vec::new(),
        budgets: Vec::new(),
        recurring: Vec::new(),
        name: "Keuangan Saya".into(),
        categories: Vec::new(),
        gold: Vec::new(),
        gold_history: Vec::new(),
        gold_movements: Vec::new(),
    }
}

pub struct Store {
    conn: Connection,
}

impl Store {
    /// Membuka (dan membuat bila perlu) database di `path`.
    pub fn open(path: &Path) -> Result<Self, String> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Gagal membuat folder data: {e}"))?;
        }
        let conn = Connection::open(path).map_err(err)?;
        Self::init(conn)
    }

    /// Membuka database default di folder data lokal pengguna.
    pub fn open_default() -> Result<Self, String> {
        Self::open(&default_db_path()?)
    }

    /// Opens the isolated demo database and reports whether its file was newly created.
    /// Callers may seed demo data only when this flag is true.
    pub fn open_default_with_created() -> Result<(Self, PathBuf, bool), String> {
        let path = default_db_path()?;
        let created = !path.exists();
        let store = Self::open(&path)?;
        Ok((store, path, created))
    }

    /// Database in-memory (berguna untuk tes).
    pub fn open_in_memory() -> Result<Self, String> {
        Self::init(Connection::open_in_memory().map_err(err)?)
    }

    fn init(conn: Connection) -> Result<Self, String> {
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS finance_state (
                id INTEGER PRIMARY KEY CHECK(id = 1),
                revision INTEGER NOT NULL,
                data TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS receipt_blobs (
                entry_id TEXT PRIMARY KEY NOT NULL,
                data BLOB NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sync_metadata (
                id INTEGER PRIMARY KEY CHECK(id = 1),
                base_version TEXT NOT NULL,
                base_revision INTEGER NOT NULL
            );",
        )
        .map_err(err)?;
        let json = serde_json::to_string(&initial_data()).map_err(err)?;
        conn.execute(
            "INSERT OR IGNORE INTO finance_state (id, revision, data) VALUES (1, 1, ?1)",
            params![json],
        )
        .map_err(err)?;
        Ok(Self { conn })
    }

    /// Memuat data beserta revisinya.
    pub fn load(&self) -> Result<(FinanceData, u64), String> {
        let tx = self.conn.unchecked_transaction().map_err(err)?;
        let (revision, json): (i64, String) = tx
            .query_row(
                "SELECT revision, data FROM finance_state WHERE id = 1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .map_err(err)?;
        let mut data: FinanceData =
            serde_json::from_str(&json).map_err(|e| format!("Data tersimpan rusak: {e}"))?;
        {
            let mut stmt = tx
                .prepare("SELECT entry_id, length(data), data FROM receipt_blobs")
                .map_err(err)?;
            let mut rows = stmt.query([]).map_err(err)?;
            let mut total_bytes = 0usize;
            while let Some(row) = rows.next().map_err(err)? {
                let entry_id: String = row.get(0).map_err(err)?;
                let byte_len = usize::try_from(row.get::<_, i64>(1).map_err(err)?)
                    .map_err(|_| "Ukuran lampiran di database tidak valid.".to_string())?;
                total_bytes = total_bytes
                    .checked_add(byte_len)
                    .ok_or_else(|| "Total lampiran di database terlalu besar.".to_string())?;
                if byte_len > MAX_ATTACHMENT_BYTES || total_bytes > MAX_TOTAL_ATTACHMENT_BYTES {
                    return Err("Ukuran lampiran di database melewati batas.".into());
                }
                let bytes: Vec<u8> = row.get(2).map_err(err)?;
                let entry = data
                    .entries
                    .iter_mut()
                    .find(|entry| entry.id == entry_id)
                    .ok_or_else(|| {
                        format!(
                            "Data struk di database tidak memiliki transaksi terkait (id: {entry_id})."
                        )
                    })?;
                let receipt = entry.receipt.as_mut().ok_or_else(|| {
                    format!(
                        "Data struk di database tidak memiliki metadata transaksi (id: {entry_id})."
                    )
                })?;
                receipt.data_hex = encode_hex(&bytes);
            }
        }
        validate(&data).map_err(|e| format!("Data tersimpan tidak valid: {e}"))?;
        tx.commit().map_err(err)?;
        Ok((data, to_u64(revision)?))
    }

    /// The cloud version and local revision that form the last successful sync base.
    pub fn sync_base(&self) -> Result<Option<(String, u64)>, String> {
        let row = self.conn.query_row(
            "SELECT base_version, base_revision FROM sync_metadata WHERE id = 1",
            [],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)),
        );
        match row {
            Ok((version, revision)) => Ok(Some((version, to_u64(revision)?))),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(error) => Err(err(error)),
        }
    }

    pub fn set_sync_base(&mut self, version: &str, revision: u64) -> Result<(), String> {
        let revision =
            i64::try_from(revision).map_err(|_| "Revisi sinkronisasi tidak valid.".to_string())?;
        self.conn.execute(
            "INSERT INTO sync_metadata (id, base_version, base_revision) VALUES (1, ?1, ?2) \
             ON CONFLICT(id) DO UPDATE SET base_version = excluded.base_version, base_revision = excluded.base_revision",
            params![version, revision],
        ).map_err(err)?;
        Ok(())
    }

    /// Menyimpan data bila `expected_revision` masih sama dengan revisi di database.
    /// Mengembalikan revisi baru. Gagal bila data sudah diubah di tempat lain.
    pub fn save(&mut self, data: &FinanceData, expected_revision: u64) -> Result<u64, String> {
        validate(data)?;
        let mut core = data.clone();
        let blobs: Vec<(String, Vec<u8>)> = core
            .entries
            .iter_mut()
            .filter_map(|entry| {
                let receipt = entry.receipt.as_mut()?;
                let bytes = decode_hex(&receipt.data_hex)?;
                receipt.data_hex.clear();
                Some((entry.id.clone(), bytes))
            })
            .collect();
        let json = serde_json::to_string(&core).map_err(err)?;
        if json.len() > MAX_DATA_BYTES {
            return Err(format!(
                "Data terlalu besar ({} byte, batas {} byte).",
                json.len(),
                MAX_DATA_BYTES
            ));
        }
        let expected =
            i64::try_from(expected_revision).map_err(|_| "Revisi tidak valid.".to_string())?;

        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(err)?;
        let current: i64 = tx
            .query_row(
                "SELECT revision FROM finance_state WHERE id = 1",
                [],
                |row| row.get(0),
            )
            .map_err(err)?;
        if current != expected {
            return Err(format!(
                "Konflik revisi: diharapkan {expected}, saat ini {current}. Muat ulang data sebelum menyimpan."
            ));
        }
        let updated = tx
            .execute(
                "UPDATE finance_state SET revision = revision + 1, data = ?1 \
                 WHERE id = 1 AND revision = ?2",
                params![json, expected],
            )
            .map_err(err)?;
        if updated != 1 {
            return Err("Konflik revisi: data berubah saat disimpan. Muat ulang.".into());
        }
        let mut existing = std::collections::HashMap::new();
        {
            let mut stmt = tx
                .prepare("SELECT entry_id, data FROM receipt_blobs")
                .map_err(err)?;
            let mut rows = stmt.query([]).map_err(err)?;
            while let Some(row) = rows.next().map_err(err)? {
                existing.insert(
                    row.get::<_, String>(0).map_err(err)?,
                    row.get::<_, Vec<u8>>(1).map_err(err)?,
                );
            }
        }
        let wanted: std::collections::HashSet<&str> = blobs
            .iter()
            .map(|(entry_id, _)| entry_id.as_str())
            .collect();
        for entry_id in existing.keys().filter(|id| !wanted.contains(id.as_str())) {
            tx.execute("DELETE FROM receipt_blobs WHERE entry_id = ?1", [entry_id])
                .map_err(err)?;
        }
        for (entry_id, bytes) in &blobs {
            if existing.get(entry_id) == Some(bytes) {
                continue;
            }
            tx.execute(
                "INSERT INTO receipt_blobs (entry_id, data) VALUES (?1, ?2) \
                 ON CONFLICT(entry_id) DO UPDATE SET data = excluded.data",
                params![entry_id, bytes],
            )
            .map_err(err)?;
        }
        tx.commit().map_err(err)?;
        to_u64(current + 1)
    }

    /// Validate and clone a portable backup only when the bounded JSON payload fits.
    pub fn export_json(&self) -> Result<Vec<u8>, String> {
        let (data, _) = self.load()?;
        let json = serde_json::to_vec(&data).map_err(err)?;
        if json.len() > MAX_BACKUP_BYTES {
            return Err("Cadangan melebihi batas 144 MiB.".into());
        }
        Ok(json)
    }

    /// Restore a portable JSON backup through the same validation and atomic save path.
    pub fn import_json(&mut self, bytes: &[u8], expected_revision: u64) -> Result<u64, String> {
        if bytes.len() > MAX_BACKUP_BYTES {
            return Err("Cadangan melebihi batas 144 MiB.".into());
        }
        let mut data: FinanceData =
            serde_json::from_slice(bytes).map_err(|e| format!("Cadangan JSON tidak valid: {e}"))?;
        migrate_v2_gold(&mut data)?;
        self.save(&data, expected_revision)
    }
}

fn encode_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0x0f) as usize] as char);
    }
    out
}

fn decode_hex(text: &str) -> Option<Vec<u8>> {
    let (pairs, rest) = text.as_bytes().as_chunks::<2>();
    if !rest.is_empty() {
        return None;
    }
    pairs
        .iter()
        .map(|pair| {
            let hi = (pair[0] as char).to_digit(16)? as u8;
            let lo = (pair[1] as char).to_digit(16)? as u8;
            Some((hi << 4) | lo)
        })
        .collect()
}

fn err(e: impl std::fmt::Display) -> String {
    format!("Kesalahan database: {e}")
}

fn to_u64(v: i64) -> Result<u64, String> {
    u64::try_from(v).map_err(|_| "Revisi di database negatif.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    /// Folder sementara unik yang dihapus saat drop.
    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            let nanos = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let dir =
                std::env::temp_dir().join(format!("fintrack-test-{}-{nanos}", std::process::id()));
            TempDir(dir)
        }

        fn db_path(&self) -> PathBuf {
            self.0.join(DB_FILE)
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn initial_state_has_cash_wallet_and_revision_one() {
        let tmp = TempDir::new();
        let store = Store::open(&tmp.db_path()).unwrap();
        let (data, revision) = store.load().unwrap();
        assert_eq!(revision, 1);
        assert_eq!(data.wallets.len(), 1);
        assert_eq!(data.wallets[0].name, "Tunai");
        assert_eq!(data.wallets[0].kind, WalletKind::Cash);
        assert_eq!(data.wallets[0].opening_balance, 0);
    }

    #[test]
    fn save_with_current_revision_increments_revision() {
        let tmp = TempDir::new();
        let mut store = Store::open(&tmp.db_path()).unwrap();
        let (mut data, revision) = store.load().unwrap();
        data.name = "Baru".into();
        let new_revision = store.save(&data, revision).unwrap();
        assert_eq!(new_revision, revision + 1);

        let (loaded, loaded_revision) = store.load().unwrap();
        assert_eq!(loaded_revision, new_revision);
        assert_eq!(loaded.name, "Baru");
    }

    #[test]
    fn saved_finance_data_survives_database_reopen() {
        let tmp = TempDir::new();
        let path = tmp.db_path();
        let (revision, expected) = {
            let mut store = Store::open(&path).unwrap();
            let (mut data, revision) = store.load().unwrap();
            data.name = "Restart test".into();
            data.entries.push(crate::model::Entry {
                id: "persisted-entry".into(),
                kind: crate::model::EntryKind::Income,
                amount: 123_456,
                wallet_id: data.wallets[0].id.clone(),
                target_wallet_id: None,
                category: "Gaji".into(),
                title: "Test".into(),
                note: None,
                date: "2026-12-01".into(),
                receipt: Some(crate::model::ReceiptAttachment {
                    filename: "receipt.png".into(),
                    mime: "image/png".into(),
                    data_hex: "89504e470d0a1a0a".into(),
                }),
                investment_grams_micros: None,
                investment_cost_basis: None,
                gold_movement: None,
                gold_source_wallet_id: None,
                web_receipt_empty: false,
            });
            data.budgets.push(crate::model::Budget {
                id: "custom-budget".into(),
                category: "Gaji".into(),
                limit: 200_000,
                title: Some("Custom period".into()),
                period: None,
                start_date: Some("2026-12-01".into()),
                end_date: Some("2026-12-31".into()),
                repeat_monthly: false,
            });
            data.gold.push(crate::model::GoldPosition {
                id: "gold-1".into(),
                name: "Emas 1g".into(),
                grams_milli: 1_000,
                cost_per_gram: 1_000_000,
                quote_per_gram: 1_100_000,
            });
            (store.save(&data, revision).unwrap(), data)
        };
        let store = Store::open(&path).unwrap();
        let (loaded, loaded_revision) = store.load().unwrap();
        assert_eq!(loaded_revision, revision);
        assert_eq!(loaded, expected);
    }

    #[test]
    fn v2_json_restore_migrates_gold_grams_milli_to_investment_wallet() {
        let tmp = TempDir::new();
        let mut store = Store::open(&tmp.db_path()).unwrap();
        // v2 backups use gramsMilli and do not contain the later wallet or history fields.
        let backup = br##"{
            "wallets":[{"id":"cash-v2","name":"Tunai","kind":"cash","openingBalance":0,"color":"#22c55e","archived":false,"goal":null}],
            "entries":[],"budgets":[],"recurring":[],"name":"Cadangan v2",
            "categories":[],
            "gold":[{"id":"gold-v2","name":"Emas","gramsMilli":1250,"costPerGram":1000000,"quotePerGram":1100000}],
            "goldHistory":[{"id":"history-v2","positionId":"gold-v2","action":"updated","at":"2026-12-01T12:00:00Z","name":"Emas lama","gramsMilli":750,"costPerGram":900000,"quotePerGram":1100000}]
        }"##;

        let revision = store.import_json(backup, 1).unwrap();
        let (restored, loaded_revision) = store.load().unwrap();

        assert_eq!(revision, 2);
        assert_eq!(loaded_revision, revision);
        assert!(restored.gold.is_empty());
        assert_eq!(restored.wallets.len(), 2);
        let gold = &restored.wallets[1];
        assert_eq!(gold.id, "gold-v2");
        assert_eq!(gold.kind, WalletKind::Investment);
        assert_eq!(
            gold.investment_asset,
            Some(crate::model::InvestmentAsset::Gold)
        );
        assert_eq!(gold.opening_gold_micros, 1_250_000);
        assert_eq!(gold.gold_quote_per_gram, Some(1_100_000));
        assert_eq!(restored.gold_history[0].grams_milli, 750);
    }

    #[test]
    fn rejected_v2_gold_restore_is_atomic() {
        let tmp = TempDir::new();
        let mut store = Store::open(&tmp.db_path()).unwrap();
        let (mut before, revision) = store.load().unwrap();
        before.name = "Keep this data".into();
        let revision = store.save(&before, revision).unwrap();
        let backup = br##"{
            "wallets":[{"id":"cash-v2","name":"Tunai","kind":"cash","openingBalance":0,"color":"#22c55e","archived":false,"goal":null}],
            "entries":[],"budgets":[],"recurring":[],"name":"Rejected",
            "gold":[{"id":"gold-v2","name":"Overflow","gramsMilli":9223372036854776,"costPerGram":1000000,"quotePerGram":1100000}]
        }"##;

        assert!(store.import_json(backup, revision).is_err());
        let (after, after_revision) = store.load().unwrap();
        assert_eq!(after, before);
        assert_eq!(after_revision, revision);
    }

    #[test]
    fn isolated_default_path_uses_codex_demo_directory() {
        assert!(default_db_path()
            .unwrap()
            .to_string_lossy()
            .contains("app.fintrack.codex.demo.v4"));
    }

    #[test]
    fn stale_revision_is_rejected() {
        let tmp = TempDir::new();
        let mut store = Store::open(&tmp.db_path()).unwrap();
        let (mut first, revision) = store.load().unwrap();
        let (mut second, _) = store.load().unwrap();

        first.name = "Pertama".into();
        store.save(&first, revision).unwrap();

        // Penyimpanan kedua memakai revisi lama -> harus konflik.
        second.name = "Kedua".into();
        assert!(store.save(&second, revision).is_err());

        let (loaded, _) = store.load().unwrap();
        assert_eq!(loaded.name, "Pertama");
    }

    #[test]
    fn invalid_data_is_not_saved() {
        let tmp = TempDir::new();
        let mut store = Store::open(&tmp.db_path()).unwrap();
        let (mut data, revision) = store.load().unwrap();
        data.wallets[0].name = "   ".into();
        assert!(store.save(&data, revision).is_err());
        assert_eq!(store.load().unwrap().1, revision);
    }

    #[test]
    fn failed_receipt_write_rolls_back_state_and_revision() {
        use crate::model::{Entry, EntryKind, ReceiptAttachment};

        let tmp = TempDir::new();
        let mut store = Store::open(&tmp.db_path()).unwrap();
        let (mut data, revision) = store.load().unwrap();
        data.name = "Must roll back".into();
        data.entries.push(Entry {
            id: "rollback-receipt".into(),
            kind: EntryKind::Expense,
            amount: 100,
            wallet_id: data.wallets[0].id.clone(),
            target_wallet_id: None,
            category: "Lainnya".into(),
            title: "Rollback".into(),
            note: None,
            date: "2026-12-01".into(),
            receipt: Some(ReceiptAttachment {
                filename: "receipt.png".into(),
                mime: "image/png".into(),
                data_hex: "89504e470d0a1a0a".into(),
            }),
            investment_grams_micros: None,
            investment_cost_basis: None,
            gold_movement: None,
            gold_source_wallet_id: None,
            web_receipt_empty: false,
        });
        store
            .conn
            .execute_batch(
                "CREATE TRIGGER reject_receipt BEFORE INSERT ON receipt_blobs
                 BEGIN SELECT RAISE(ABORT, 'forced receipt write failure'); END;",
            )
            .unwrap();

        assert!(store.save(&data, revision).is_err());
        let (loaded, loaded_revision) = store.load().unwrap();
        assert_eq!(loaded_revision, revision);
        assert_eq!(loaded, initial_data());
        let blob_count: i64 = store
            .conn
            .query_row("SELECT count(*) FROM receipt_blobs", [], |row| row.get(0))
            .unwrap();
        assert_eq!(blob_count, 0);
    }

    #[test]
    fn rejected_gold_withdrawal_leaves_saved_state_and_revision_unchanged() {
        use crate::model::{GoldMovement, GoldMovementKind, InvestmentAsset};

        let tmp = TempDir::new();
        let mut store = Store::open(&tmp.db_path()).unwrap();
        let (mut data, revision) = store.load().unwrap();
        data.wallets.push(Wallet {
            id: "gold-wallet".into(),
            name: "Emas".into(),
            kind: WalletKind::Investment,
            opening_balance: 0,
            color: "#d9a441".into(),
            archived: false,
            web_archived_present: false,
            preferred_wallet_id: None,
            goal: None,
            investment_asset: Some(InvestmentAsset::Gold),
            opening_gold_micros: 0,
            gold_quote_per_gram: Some(1_100_000),
            gold_cost_per_gram: Some(1_000_000),
        });
        let revision = store.save(&data, revision).unwrap();
        let mut rejected = data.clone();
        rejected.gold_movements.push(GoldMovement {
            id: "empty-withdrawal".into(),
            wallet_id: "gold-wallet".into(),
            kind: GoldMovementKind::Withdrawal,
            micrograms: 1,
            date: "2026-12-01".into(),
            funding_wallet_id: None,
            destination_wallet_id: None,
            note: None,
        });

        assert!(store.save(&rejected, revision).is_err());
        let (loaded, loaded_revision) = store.load().unwrap();
        assert_eq!(loaded, data);
        assert_eq!(loaded_revision, revision);
    }

    #[test]
    fn receipt_blob_round_trips_and_is_not_kept_in_core_json() {
        use crate::model::{Entry, EntryKind, ReceiptAttachment};

        let tmp = TempDir::new();
        let path = tmp.db_path();
        let mut store = Store::open(&path).unwrap();
        let (mut data, revision) = store.load().unwrap();
        data.entries.push(Entry {
            id: "receipt-entry".into(),
            kind: EntryKind::Expense,
            amount: 1_000,
            wallet_id: data.wallets[0].id.clone(),
            target_wallet_id: None,
            category: "Lainnya".into(),
            title: "Lampiran".into(),
            note: None,
            date: "2026-12-01".into(),
            receipt: Some(ReceiptAttachment {
                filename: "nota.png".into(),
                mime: "image/png".into(),
                data_hex: "89504e470d0a1a0a".into(),
            }),
            investment_grams_micros: None,
            investment_cost_basis: None,
            gold_movement: None,
            gold_source_wallet_id: None,
            web_receipt_empty: false,
        });
        let next = store.save(&data, revision).unwrap();
        drop(store);

        let conn = Connection::open(&path).unwrap();
        let json: String = conn
            .query_row("SELECT data FROM finance_state WHERE id = 1", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert!(!json.contains("89504e470d0a1a0a"));
        let (entry_id, blob): (String, Vec<u8>) = conn
            .query_row("SELECT entry_id, data FROM receipt_blobs", [], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })
            .unwrap();
        assert_eq!(entry_id, "receipt-entry");
        assert_eq!(blob, vec![0x89, b'P', b'N', b'G', 13, 10, 26, 10]);

        let store = Store::open(&path).unwrap();
        let (loaded, loaded_revision) = store.load().unwrap();
        assert_eq!(loaded_revision, next);
        assert_eq!(
            loaded.entries[0].receipt.as_ref().unwrap().data_hex,
            "89504e470d0a1a0a"
        );
    }

    #[test]
    fn orphan_receipt_blob_is_reported_as_corruption_instead_of_silently_dropped() {
        use crate::model::{Entry, EntryKind, ReceiptAttachment};

        let mut store = Store::open_in_memory().unwrap();
        let (mut data, revision) = store.load().unwrap();
        data.entries.push(Entry {
            id: "receipt-corrupt-test".into(),
            kind: EntryKind::Expense,
            amount: 1,
            wallet_id: data.wallets[0].id.clone(),
            target_wallet_id: None,
            category: "Lainnya".into(),
            title: "Struk test".into(),
            note: None,
            date: "2026-12-01".into(),
            receipt: Some(ReceiptAttachment {
                filename: "receipt.png".into(),
                mime: "image/png".into(),
                data_hex: "89504e470d0a1a0a".into(),
            }),
            investment_grams_micros: None,
            investment_cost_basis: None,
            gold_movement: None,
            gold_source_wallet_id: None,
            web_receipt_empty: false,
        });
        store.save(&data, revision).unwrap();
        store
            .conn
            .execute(
                "UPDATE finance_state SET data = ?1 WHERE id = 1",
                [serde_json::to_string(&crate::storage::initial_data()).unwrap()],
            )
            .unwrap();

        let error = store.load().unwrap_err();
        assert!(error.contains("struk"));
        assert!(error.contains("receipt-corrupt-test"));
    }

    #[test]
    fn legacy_inline_receipt_json_remains_readable() {
        let tmp = TempDir::new();
        let store = Store::open(&tmp.db_path()).unwrap();
        let (mut data, _) = store.load().unwrap();
        data.entries.push(crate::model::Entry {
            id: "legacy-receipt".into(),
            kind: crate::model::EntryKind::Expense,
            amount: 1,
            wallet_id: data.wallets[0].id.clone(),
            target_wallet_id: None,
            category: "Lainnya".into(),
            title: "Lama".into(),
            note: None,
            date: "2026-12-01".into(),
            receipt: Some(crate::model::ReceiptAttachment {
                filename: "old.png".into(),
                mime: "image/png".into(),
                data_hex: "89504e470d0a1a0a".into(),
            }),
            investment_grams_micros: None,
            investment_cost_basis: None,
            gold_movement: None,
            gold_source_wallet_id: None,
            web_receipt_empty: false,
        });
        let json = serde_json::to_string(&data).unwrap();
        store
            .conn
            .execute("UPDATE finance_state SET data = ?1 WHERE id = 1", [json])
            .unwrap();
        let (loaded, _) = store.load().unwrap();
        assert_eq!(
            loaded.entries[0].receipt.as_ref().unwrap().data_hex,
            "89504e470d0a1a0a"
        );
    }

    #[test]
    fn large_receipts_survive_backup_restore_and_stale_save_is_atomic() {
        use crate::model::{Entry, EntryKind, ReceiptAttachment, MAX_CORE_DATA_BYTES};

        let tmp = TempDir::new();
        let mut store = Store::open(&tmp.db_path()).unwrap();
        let (mut data, revision) = store.load().unwrap();
        let one_receipt = 4 * 1024 * 1024 + 512 * 1024;
        for index in 0..2 {
            let mut bytes = vec![0u8; one_receipt];
            bytes[..8].copy_from_slice(b"\x89PNG\r\n\x1a\n");
            data.entries.push(Entry {
                id: format!("large-{index}"),
                kind: EntryKind::Expense,
                amount: 10,
                wallet_id: data.wallets[0].id.clone(),
                target_wallet_id: None,
                category: "Lainnya".into(),
                title: format!("Receipt {index}"),
                note: None,
                date: "2026-12-01".into(),
                receipt: Some(ReceiptAttachment {
                    filename: format!("large-{index}.png"),
                    mime: "image/png".into(),
                    data_hex: encode_hex(&bytes),
                }),
                investment_grams_micros: None,
                investment_cost_basis: None,
                gold_movement: None,
                gold_source_wallet_id: None,
                web_receipt_empty: false,
            });
        }
        let saved_revision = store.save(&data, revision).unwrap();
        let backup = store.export_json().unwrap();
        assert!(backup.len() > MAX_CORE_DATA_BYTES);

        let restored_path = tmp.0.join("restored.sqlite3");
        let mut restored = Store::open(&restored_path).unwrap();
        let restore_revision = restored.import_json(&backup, 1).unwrap();
        let (restored_data, _) = restored.load().unwrap();
        assert_eq!(restored_data, data);

        let mut stale_copy = data.clone();
        stale_copy.entries[0].receipt = None;
        assert!(store.save(&stale_copy, revision).is_err());
        assert_eq!(
            store.load().unwrap().0.entries[0].receipt,
            data.entries[0].receipt
        );

        let mut removed = restored_data;
        removed.entries[0].receipt = None;
        restored.save(&removed, restore_revision).unwrap();
        let count: i64 = restored
            .conn
            .query_row("SELECT count(*) FROM receipt_blobs", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 1, "removed receipt BLOB must be deleted");
        assert!(restored.load().unwrap().0.entries[0].receipt.is_none());
        assert_eq!(store.load().unwrap().1, saved_revision);
    }
}
