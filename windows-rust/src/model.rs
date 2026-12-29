//! Model data FinanceTrack. Semua field diserialisasi sebagai camelCase.

use std::collections::HashSet;

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};

pub const MAX_WALLETS: usize = 100;
pub const MAX_ENTRIES: usize = 10_000;
pub const MAX_BUDGETS: usize = 200;
pub const MAX_RECURRING: usize = 500;
pub const MAX_GOLD_POSITIONS: usize = 200;
pub const MAX_GOLD_HISTORY: usize = 1_000;
pub const MAX_ATTACHMENT_BYTES: usize = 5 * 1024 * 1024;
pub const MAX_TOTAL_ATTACHMENT_BYTES: usize = 64 * 1024 * 1024;
pub const MAX_CORE_DATA_BYTES: usize = 16 * 1024 * 1024;
pub const MAX_BACKUP_BYTES: usize = MAX_CORE_DATA_BYTES + 2 * MAX_TOTAL_ATTACHMENT_BYTES;
/// Defensible per-record ceiling: 100 trillion rupiah (keeps aggregate math bounded).
pub const MAX_AMOUNT: i64 = 100_000_000_000_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WalletKind {
    Bank,
    Ewallet,
    Cash,
    Credit,
    Investment,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EntryKind {
    Income,
    Expense,
    Transfer,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RecurringKind {
    Income,
    Expense,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Frequency {
    Weekly,
    Monthly,
    Yearly,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Wallet {
    pub id: String,
    pub name: String,
    pub kind: WalletKind,
    pub opening_balance: i64,
    pub color: String,
    #[serde(default)]
    pub archived: bool,
    #[serde(default)]
    pub web_archived_present: bool,
    pub goal: Option<i64>,
    #[serde(default)]
    pub investment_asset: Option<InvestmentAsset>,
    /// Web-only preference retained for investment wallets.
    #[serde(default)]
    pub preferred_wallet_id: Option<String>,
    #[serde(default)]
    pub opening_gold_micros: i64,
    #[serde(default)]
    pub gold_quote_per_gram: Option<i64>,
    #[serde(default)]
    pub gold_cost_per_gram: Option<i64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InvestmentAsset {
    Money,
    Gold,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GoldMovementKind {
    Deposit,
    Withdrawal,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoldMovement {
    pub id: String,
    pub wallet_id: String,
    pub kind: GoldMovementKind,
    /// Quantity in micrograms (six decimal places of a gram).
    pub micrograms: i64,
    pub date: String,
    /// Optional cash wallet links are provenance only; they never alter IDR balances.
    pub funding_wallet_id: Option<String>,
    pub destination_wallet_id: Option<String>,
    pub note: Option<String>,
}

/// Transaksi. `date` berformat `YYYY-MM-DD`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub kind: EntryKind,
    pub amount: i64,
    pub wallet_id: String,
    pub target_wallet_id: Option<String>,
    pub category: String,
    pub title: String,
    pub note: Option<String>,
    pub date: String,
    /// Image attachment (PNG, JPEG, or WebP), stored as hex for portable JSON backups.
    #[serde(default)]
    pub receipt: Option<ReceiptAttachment>,
    #[serde(default)]
    pub web_receipt_empty: bool,
    /// Web snapshot's fractional investment quantity, represented in micrograms.
    #[serde(default)]
    pub investment_grams_micros: Option<i64>,
    #[serde(default)]
    pub investment_cost_basis: Option<i64>,
    #[serde(default)]
    pub gold_movement: Option<GoldMovementKind>,
    #[serde(default)]
    pub gold_source_wallet_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptAttachment {
    pub filename: String,
    pub mime: String,
    pub data_hex: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoldPosition {
    pub id: String,
    pub name: String,
    /// Grams in thousandths of a gram for fractional holdings.
    pub grams_milli: i64,
    /// Average acquisition cost and manual current quote, rupiah per gram.
    pub cost_per_gram: i64,
    pub quote_per_gram: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GoldAction {
    Created,
    Updated,
    Deleted,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GoldHistoryEntry {
    pub id: String,
    pub position_id: String,
    pub action: GoldAction,
    pub at: String,
    /// Snapshot fields preserve deleted holdings for local history.
    pub name: String,
    /// Archived snapshots retain the v2 thousandths-of-gram unit verbatim.
    pub grams_milli: i64,
    pub cost_per_gram: i64,
    pub quote_per_gram: i64,
}

/// Anggaran per kategori: bulanan (`period`), seluruh waktu, atau tanggal custom.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Budget {
    pub id: String,
    pub category: String,
    pub limit: i64,
    pub title: Option<String>,
    pub period: Option<String>,
    #[serde(default)]
    pub start_date: Option<String>,
    #[serde(default)]
    pub end_date: Option<String>,
    /// Web's repeatEveryDays=30 marker for recurring monthly budgets.
    #[serde(default)]
    pub repeat_monthly: bool,
}

/// Jadwal transaksi berulang. `next_date` berformat `YYYY-MM-DD`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Recurring {
    pub id: String,
    pub title: String,
    pub kind: RecurringKind,
    pub amount: i64,
    pub wallet_id: String,
    pub category: String,
    pub frequency: Frequency,
    pub next_date: String,
    /// Original day of month, kept to avoid Jan 31 → Feb 28 → Mar 28 drift.
    #[serde(default)]
    pub anchor_day: Option<u32>,
    pub active: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FinanceData {
    pub wallets: Vec<Wallet>,
    pub entries: Vec<Entry>,
    pub budgets: Vec<Budget>,
    pub recurring: Vec<Recurring>,
    pub name: String,
    /// Kategori khusus yang ditambahkan pengguna (opsional; data lama tetap terbaca).
    #[serde(default)]
    pub categories: Vec<String>,
    #[serde(default)]
    pub gold: Vec<GoldPosition>,
    #[serde(default)]
    pub gold_history: Vec<GoldHistoryEntry>,
    #[serde(default)]
    pub gold_movements: Vec<GoldMovement>,
}

/// Convert an explicitly selected v2 backup into v3 gold wallets. This is never
/// called during normal startup. Legacy snapshots remain intact, including cost
/// basis and deleted-position history; no cash transactions are synthesized.
pub fn migrate_v2_gold(data: &mut FinanceData) -> Result<usize, String> {
    if data.gold.is_empty() {
        return Ok(0);
    }
    let regular_wallet_count = data
        .wallets
        .iter()
        .filter(|wallet| wallet.investment_asset != Some(InvestmentAsset::Gold))
        .count();
    let existing_gold_wallet_count = data
        .wallets
        .iter()
        .filter(|wallet| wallet.investment_asset == Some(InvestmentAsset::Gold))
        .count();
    if regular_wallet_count > MAX_WALLETS
        || existing_gold_wallet_count.saturating_add(data.gold.len()) > MAX_GOLD_POSITIONS
    {
        return Err("Impor emas melebihi batas jumlah dompet atau aset emas.".into());
    }
    let existing: HashSet<&str> = data.wallets.iter().map(|w| w.id.as_str()).collect();
    if data.gold.iter().any(|g| existing.contains(g.id.as_str())) {
        return Err("Impor emas dibatalkan karena ID aset sudah dipakai dompet.".into());
    }
    let count = data.gold.len();
    let mut migrated = Vec::with_capacity(count);
    for position in &data.gold {
        let opening_gold_micros = position
            .grams_milli
            .checked_mul(1_000)
            .ok_or_else(|| format!("Jumlah emas {} terlalu besar untuk impor.", position.name))?;
        migrated.push(Wallet {
            id: position.id.clone(),
            name: position.name.clone(),
            kind: WalletKind::Investment,
            opening_balance: 0,
            color: "#d9a441".into(),
            archived: false,
            web_archived_present: false,
            preferred_wallet_id: None,
            goal: None,
            investment_asset: Some(InvestmentAsset::Gold),
            opening_gold_micros,
            gold_quote_per_gram: Some(position.quote_per_gram),
            gold_cost_per_gram: Some(position.cost_per_gram),
        });
    }
    data.wallets.extend(migrated);
    data.gold.clear();
    Ok(count)
}

/// Parse tanggal `YYYY-MM-DD` (harus tepat 10 karakter).
pub fn parse_date(s: &str) -> Option<NaiveDate> {
    if s.len() != 10 {
        return None;
    }
    NaiveDate::parse_from_str(s, "%Y-%m-%d").ok()
}

/// Periksa bulan berformat `YYYY-MM`.
pub fn is_valid_month(s: &str) -> bool {
    s.len() == 7 && NaiveDate::parse_from_str(&format!("{s}-01"), "%Y-%m-%d").is_ok()
}

/// Memvalidasi data keuangan: batas jumlah, ID unik, referensi dompet,
/// tanggal, dan jumlah harus > 0.
pub fn validate(data: &FinanceData) -> Result<(), String> {
    let regular_wallet_count = data
        .wallets
        .iter()
        .filter(|wallet| wallet.investment_asset != Some(InvestmentAsset::Gold))
        .count();
    check_limit("dompet", regular_wallet_count, MAX_WALLETS)?;
    check_limit("transaksi", data.entries.len(), MAX_ENTRIES)?;
    check_limit("anggaran", data.budgets.len(), MAX_BUDGETS)?;
    check_limit("jadwal berulang", data.recurring.len(), MAX_RECURRING)?;
    check_limit("riwayat emas", data.gold_history.len(), MAX_GOLD_HISTORY)?;
    let gold_wallet_count = data
        .wallets
        .iter()
        .filter(|wallet| wallet.investment_asset == Some(InvestmentAsset::Gold))
        .count();
    check_limit(
        "investasi emas",
        data.gold.len().saturating_add(gold_wallet_count),
        MAX_GOLD_POSITIONS,
    )?;

    let wallet_ids = unique_ids("dompet", data.wallets.iter().map(|w| w.id.as_str()))?;
    for w in &data.wallets {
        if w.name.trim().is_empty() {
            return Err(format!("Nama dompet tidak boleh kosong (id: {}).", w.id));
        }
        if w.opening_balance.unsigned_abs() > MAX_AMOUNT as u64
            || w.goal.is_some_and(|goal| goal <= 0 || goal > MAX_AMOUNT)
        {
            return Err(format!(
                "Saldo awal atau target dompet di luar batas (id: {}).",
                w.id
            ));
        }
        match w.investment_asset {
            Some(InvestmentAsset::Gold)
                if w.kind == WalletKind::Investment
                    && w.opening_balance == 0
                    && w.opening_gold_micros >= 0
                    && w.opening_gold_micros <= 1_000_000_000_000_000
                    && w.gold_quote_per_gram
                        .is_none_or(|q| q > 0 && q <= MAX_AMOUNT)
                    && w.gold_cost_per_gram
                        .is_none_or(|q| q > 0 && q <= MAX_AMOUNT) => {}
            Some(InvestmentAsset::Gold) => {
                return Err(format!("Data dompet emas tidak valid (id: {}).", w.id));
            }
            Some(InvestmentAsset::Money) | None
                if w.opening_gold_micros == 0
                    && w.gold_quote_per_gram.is_none()
                    && w.gold_cost_per_gram.is_none() => {}
            Some(InvestmentAsset::Money) | None => {
                return Err(format!("Data investasi dompet tidak valid (id: {}).", w.id))
            }
        }
    }

    unique_ids("transaksi", data.entries.iter().map(|e| e.id.as_str()))?;
    let mut total_receipt_bytes = 0usize;
    for e in &data.entries {
        let is_gold_movement = e.gold_movement.is_some();
        if (!is_gold_movement && e.amount <= 0) || e.amount > MAX_AMOUNT {
            return Err(format!(
                "Jumlah transaksi harus lebih dari 0 (id: {}).",
                e.id
            ));
        }
        if !wallet_ids.contains(e.wallet_id.as_str()) {
            return Err(format!("Dompet tidak ditemukan untuk transaksi {}.", e.id));
        }
        if is_gold_movement {
            let wallet = data.wallets.iter().find(|w| w.id == e.wallet_id);
            if e.kind != EntryKind::Transfer
                || e.amount != 0
                || e.target_wallet_id.is_some()
                || wallet.is_none_or(|w| w.investment_asset != Some(InvestmentAsset::Gold))
                || e.investment_grams_micros.is_none_or(|n| n <= 0)
                || e.investment_cost_basis.is_some()
                || e.gold_source_wallet_id.as_deref().is_some_and(|id| {
                    !data.wallets.iter().any(|w| {
                        w.id == id
                            && matches!(
                                w.kind,
                                WalletKind::Bank | WalletKind::Ewallet | WalletKind::Cash
                            )
                    })
                })
            {
                return Err(format!(
                    "Catatan pergerakan emas tidak valid (id: {}).",
                    e.id
                ));
            }
        } else if e.kind == EntryKind::Transfer {
            let target = e
                .target_wallet_id
                .as_deref()
                .ok_or_else(|| format!("Transfer {} membutuhkan dompet tujuan.", e.id))?;
            if target == e.wallet_id {
                return Err(format!(
                    "Transfer {} tidak boleh ke dompet yang sama.",
                    e.id
                ));
            }
            if !wallet_ids.contains(target) {
                return Err(format!(
                    "Dompet tujuan tidak ditemukan untuk transfer {}.",
                    e.id
                ));
            }
        }
        if !is_gold_movement
            && e.investment_grams_micros.is_none()
            && data.wallets.iter().any(|w| {
                w.investment_asset == Some(InvestmentAsset::Gold)
                    && (w.id == e.wallet_id || e.target_wallet_id.as_deref() == Some(w.id.as_str()))
            })
        {
            return Err(format!(
                "Dompet emas tidak dapat dipakai transaksi IDR (id: {}).",
                e.id
            ));
        }
        if parse_date(&e.date).is_none() {
            return Err(format!(
                "Tanggal transaksi {} tidak valid: {}.",
                e.id, e.date
            ));
        }
        if let Some(receipt) = &e.receipt {
            validate_receipt(receipt, &e.id)?;
            total_receipt_bytes = total_receipt_bytes
                .checked_add(receipt.data_hex.len() / 2)
                .ok_or_else(|| "Total lampiran terlalu besar.".to_string())?;
            if total_receipt_bytes > MAX_TOTAL_ATTACHMENT_BYTES {
                return Err("Total ukuran lampiran melebihi batas 64 MiB.".into());
            }
        }
    }

    unique_ids("anggaran", data.budgets.iter().map(|b| b.id.as_str()))?;
    for b in &data.budgets {
        if b.limit <= 0 || b.limit > MAX_AMOUNT {
            return Err(format!("Batas anggaran harus lebih dari 0 (id: {}).", b.id));
        }
        if let Some(period) = &b.period {
            if !is_valid_month(period) {
                return Err(format!(
                    "Periode anggaran tidak valid: {period} (id: {}).",
                    b.id
                ));
            }
        }
        if b.repeat_monthly {
            if b.start_date
                .as_deref()
                .is_none_or(|start| parse_date(start).is_none())
                || b.end_date.is_some()
                || b.period.is_some()
            {
                return Err(format!(
                    "Anggaran bulanan berulang tidak valid (id: {}).",
                    b.id
                ));
            }
        } else {
            match (&b.start_date, &b.end_date) {
                (None, None) => {}
                (Some(start), Some(end)) => {
                    let start = parse_date(start).ok_or_else(|| {
                        format!("Tanggal mulai anggaran tidak valid (id: {}).", b.id)
                    })?;
                    let end = parse_date(end).ok_or_else(|| {
                        format!("Tanggal akhir anggaran tidak valid (id: {}).", b.id)
                    })?;
                    if start > end {
                        return Err(format!("Rentang tanggal anggaran terbalik (id: {}).", b.id));
                    }
                }
                _ => {
                    return Err(format!(
                        "Anggaran rentang tanggal membutuhkan tanggal mulai dan akhir (id: {}).",
                        b.id
                    ))
                }
            }
        }
        if b.start_date.is_some() && b.period.is_some() {
            return Err(format!(
                "Anggaran hanya boleh memiliki periode bulanan atau rentang tanggal (id: {}).",
                b.id
            ));
        }
    }

    unique_ids(
        "jadwal berulang",
        data.recurring.iter().map(|r| r.id.as_str()),
    )?;
    for r in &data.recurring {
        if r.amount <= 0 || r.amount > MAX_AMOUNT {
            return Err(format!("Jumlah jadwal harus lebih dari 0 (id: {}).", r.id));
        }
        if !wallet_ids.contains(r.wallet_id.as_str()) {
            return Err(format!("Dompet tidak ditemukan untuk jadwal {}.", r.id));
        }
        if data
            .wallets
            .iter()
            .any(|w| w.id == r.wallet_id && w.investment_asset == Some(InvestmentAsset::Gold))
        {
            return Err(format!(
                "Jadwal tidak dapat memakai dompet emas (id: {}).",
                r.id
            ));
        }
        if parse_date(&r.next_date).is_none() {
            return Err(format!(
                "Tanggal jadwal {} tidak valid: {}.",
                r.id, r.next_date
            ));
        }
        if r.anchor_day.is_some_and(|day| !(1..=31).contains(&day)) {
            return Err(format!(
                "Tanggal patokan jadwal tidak valid (id: {}).",
                r.id
            ));
        }
    }

    unique_ids("investasi emas", data.gold.iter().map(|g| g.id.as_str()))?;
    let (mut gold_value_total, mut gold_cost_total) = (0i128, 0i128);
    for gold in &data.gold {
        if gold.name.trim().is_empty() || gold.name.chars().count() > 80 {
            return Err(format!(
                "Nama investasi emas tidak valid (id: {}).",
                gold.id
            ));
        }
        if gold.grams_milli <= 0
            || gold.grams_milli > 1_000_000_000_000
            || gold.cost_per_gram <= 0
            || gold.cost_per_gram > MAX_AMOUNT
            || gold.quote_per_gram <= 0
            || gold.quote_per_gram > MAX_AMOUNT
        {
            return Err(format!(
                "Jumlah atau harga investasi emas di luar batas (id: {}).",
                gold.id
            ));
        }
        gold_value_total += i128::from(gold.grams_milli) * i128::from(gold.quote_per_gram) / 1000;
        gold_cost_total += i128::from(gold.grams_milli) * i128::from(gold.cost_per_gram) / 1000;
    }
    unique_ids(
        "riwayat emas",
        data.gold_history.iter().map(|h| h.id.as_str()),
    )?;
    for event in &data.gold_history {
        if event.position_id.trim().is_empty()
            || event.name.trim().is_empty()
            || event.grams_milli <= 0
            || event.cost_per_gram <= 0
            || event.quote_per_gram <= 0
            || chrono::DateTime::parse_from_rfc3339(&event.at).is_err()
        {
            return Err(format!(
                "Snapshot riwayat emas tidak valid (id: {}).",
                event.id
            ));
        }
    }
    if gold_value_total > i128::from(i64::MAX) || gold_cost_total > i128::from(i64::MAX) {
        return Err(
            "Total nilai atau modal investasi emas melebihi batas representasi rupiah.".into(),
        );
    }

    check_limit("mutasi emas", data.gold_movements.len(), MAX_ENTRIES)?;
    unique_ids(
        "mutasi emas",
        data.gold_movements.iter().map(|m| m.id.as_str()),
    )?;
    let gold_wallets: HashSet<&str> = data
        .wallets
        .iter()
        .filter(|w| w.investment_asset == Some(InvestmentAsset::Gold))
        .map(|w| w.id.as_str())
        .collect();
    let mut ordered: Vec<(usize, &GoldMovement)> = data.gold_movements.iter().enumerate().collect();
    for movement in &data.gold_movements {
        if !gold_wallets.contains(movement.wallet_id.as_str())
            || movement.micrograms <= 0
            || movement.micrograms > 1_000_000_000_000_000
            || parse_date(&movement.date).is_none()
        {
            return Err(format!("Mutasi emas tidak valid (id: {}).", movement.id));
        }
        if (movement.funding_wallet_id.is_some() && movement.kind != GoldMovementKind::Deposit)
            || (movement.destination_wallet_id.is_some()
                && movement.kind != GoldMovementKind::Withdrawal)
        {
            return Err(format!(
                "Tautan dompet tidak sesuai jenis mutasi emas (id: {}).",
                movement.id
            ));
        }
        for related in [&movement.funding_wallet_id, &movement.destination_wallet_id]
            .into_iter()
            .flatten()
        {
            if !wallet_ids.contains(related.as_str()) || gold_wallets.contains(related.as_str()) {
                return Err(format!(
                    "Dompet tautan mutasi emas tidak valid (id: {}).",
                    movement.id
                ));
            }
        }
    }
    ordered.sort_by(|(ia, a), (ib, b)| a.date.cmp(&b.date).then(ia.cmp(ib)));
    let mut balances: std::collections::HashMap<&str, i128> = data
        .wallets
        .iter()
        .filter(|w| gold_wallets.contains(w.id.as_str()))
        .map(|w| (w.id.as_str(), i128::from(w.opening_gold_micros)))
        .collect();
    for (_, movement) in ordered {
        let balance = balances
            .get_mut(movement.wallet_id.as_str())
            .expect("validated gold wallet");
        match movement.kind {
            GoldMovementKind::Deposit => *balance += i128::from(movement.micrograms),
            GoldMovementKind::Withdrawal => {
                if *balance < i128::from(movement.micrograms) {
                    return Err(format!(
                        "Saldo emas tidak cukup pada tanggal mutasi {} (id: {}).",
                        movement.date, movement.id
                    ));
                }
                *balance -= i128::from(movement.micrograms);
            }
        }
        if *balance > 1_000_000_000_000_000 {
            return Err(format!("Saldo emas melebihi batas (id: {}).", movement.id));
        }
    }
    let total_gold_value: i128 = data
        .wallets
        .iter()
        .filter(|w| w.investment_asset == Some(InvestmentAsset::Gold))
        .map(|w| {
            let balance = *balances.get(w.id.as_str()).unwrap_or(&0);
            balance * i128::from(w.gold_quote_per_gram.unwrap_or(0)) / 1_000_000
        })
        .sum();
    if total_gold_value > i128::from(i64::MAX) {
        return Err("Total nilai pasar emas melebihi batas representasi rupiah.".into());
    }

    Ok(())
}

fn validate_receipt(receipt: &ReceiptAttachment, entry_id: &str) -> Result<(), String> {
    if receipt.filename.is_empty()
        || receipt.filename.chars().count() > 120
        || receipt.filename.contains(['/', '\\', '\0'])
    {
        return Err(format!(
            "Nama lampiran tidak valid (transaksi: {entry_id})."
        ));
    }
    if receipt.data_hex.len() > MAX_ATTACHMENT_BYTES * 2 || receipt.data_hex.len() % 2 != 0 {
        return Err(format!(
            "Ukuran struk melebihi batas (transaksi: {entry_id})."
        ));
    }
    let bytes = decode_hex(&receipt.data_hex)
        .ok_or_else(|| format!("Data struk rusak (transaksi: {entry_id})."))?;
    let valid = match receipt.mime.as_str() {
        "image/png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg" => bytes.starts_with(&[0xff, 0xd8, 0xff]),
        "image/webp" => bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP",
        _ => false,
    };
    if !valid {
        return Err(format!(
            "Struk harus berupa gambar PNG, JPEG, atau WebP yang valid (transaksi: {entry_id})."
        ));
    }
    Ok(())
}

fn decode_hex(value: &str) -> Option<Vec<u8>> {
    let (pairs, remainder) = value.as_bytes().as_chunks::<2>();
    if !remainder.is_empty() {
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

fn check_limit(what: &str, len: usize, max: usize) -> Result<(), String> {
    if len > max {
        return Err(format!("Jumlah {what} melebihi batas {max}."));
    }
    Ok(())
}

fn unique_ids<'a>(
    what: &str,
    ids: impl Iterator<Item = &'a str>,
) -> Result<HashSet<&'a str>, String> {
    let mut set = HashSet::new();
    for id in ids {
        if id.trim().is_empty() {
            return Err(format!("ID {what} tidak boleh kosong."));
        }
        if !set.insert(id) {
            return Err(format!("ID {what} ganda: {id}."));
        }
    }
    Ok(set)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn valid_data() -> FinanceData {
        FinanceData {
            wallets: vec![Wallet {
                id: "w1".into(),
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
            entries: vec![Entry {
                id: "e1".into(),
                kind: EntryKind::Income,
                amount: 1000,
                wallet_id: "w1".into(),
                target_wallet_id: None,
                category: "Gaji".into(),
                title: "Gaji".into(),
                note: None,
                date: "2026-12-01".into(),
                receipt: None,
                investment_grams_micros: None,
                investment_cost_basis: None,
                gold_movement: None,
                gold_source_wallet_id: None,
                web_receipt_empty: false,
            }],
            budgets: vec![],
            recurring: vec![],
            name: "Test".into(),
            categories: Vec::new(),
            gold: Vec::new(),
            gold_history: Vec::new(),
            gold_movements: Vec::new(),
        }
    }

    #[test]
    fn validate_accepts_valid_data() {
        assert_eq!(validate(&valid_data()), Ok(()));
    }

    #[test]
    fn validate_rejects_zero_amount() {
        let mut data = valid_data();
        data.entries[0].amount = 0;
        assert!(validate(&data).is_err());
    }

    #[test]
    fn validate_rejects_amounts_that_can_overflow_aggregates() {
        let mut data = valid_data();
        data.entries[0].amount = MAX_AMOUNT + 1;
        assert!(validate(&data).is_err());
        data.entries[0].amount = 1;
        data.wallets[0].opening_balance = i64::MIN;
        assert!(validate(&data).is_err());
    }

    #[test]
    fn validate_limits_receipt_to_supported_image_signatures() {
        let mut data = valid_data();
        data.entries[0].receipt = Some(ReceiptAttachment {
            filename: "receipt.png".into(),
            mime: "image/png".into(),
            data_hex: "89504e470d0a1a0a".into(),
        });
        assert_eq!(validate(&data), Ok(()));
        data.entries[0].receipt.as_mut().unwrap().mime = "application/x-sqlite3".into();
        assert!(validate(&data).is_err());
    }

    #[test]
    fn validate_rejects_gold_aggregate_that_cannot_fit_i64() {
        let mut data = valid_data();
        data.wallets.push(Wallet {
            id: "g1".into(),
            name: "Gold 1".into(),
            kind: WalletKind::Investment,
            opening_balance: 0,
            color: "#000000".into(),
            archived: false,
            web_archived_present: false,
            preferred_wallet_id: None,
            goal: None,
            investment_asset: Some(InvestmentAsset::Gold),
            opening_gold_micros: 1_000_000_000_000_000,
            gold_quote_per_gram: Some(MAX_AMOUNT),
            gold_cost_per_gram: None,
        });
        data.wallets.push(Wallet {
            id: "g2".into(),
            name: "Gold 2".into(),
            kind: WalletKind::Investment,
            opening_balance: 0,
            color: "#000000".into(),
            archived: false,
            web_archived_present: false,
            preferred_wallet_id: None,
            goal: None,
            investment_asset: Some(InvestmentAsset::Gold),
            opening_gold_micros: 1_000_000_000_000_000,
            gold_quote_per_gram: Some(MAX_AMOUNT),
            gold_cost_per_gram: None,
        });
        assert!(validate(&data).is_err());
    }

    #[test]
    fn gold_withdrawal_is_checked_in_chronological_order() {
        let mut data = valid_data();
        data.wallets.push(Wallet {
            id: "gold".into(),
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
            gold_quote_per_gram: Some(1_000_000),
            gold_cost_per_gram: None,
        });
        let movement = |id: &str, kind, grams, date: &str| GoldMovement {
            id: id.into(),
            wallet_id: "gold".into(),
            kind,
            micrograms: grams,
            date: date.into(),
            funding_wallet_id: None,
            destination_wallet_id: None,
            note: None,
        };
        data.gold_movements = vec![
            movement("out", GoldMovementKind::Withdrawal, 1_000_000, "2026-12-05"),
            movement("in", GoldMovementKind::Deposit, 1_000_000, "2026-12-06"),
        ];
        assert!(
            validate(&data).is_err(),
            "backdated withdrawal cannot use a future deposit"
        );
        data.gold_movements[1].date = "2026-12-04".into();
        assert!(
            validate(&data).is_ok(),
            "valid deposit-before-withdrawal order rejected: {:?}",
            validate(&data)
        );
    }

    #[test]
    fn validate_rejects_unknown_wallet_and_bad_date() {
        let mut data = valid_data();
        data.entries[0].wallet_id = "tidak-ada".into();
        assert!(validate(&data).is_err());

        let mut data = valid_data();
        data.entries[0].date = "2026-02-30".into();
        assert!(validate(&data).is_err());
    }

    #[test]
    fn camel_case_json_roundtrip() {
        let json = serde_json::to_string(&valid_data()).unwrap();
        assert!(json.contains("openingBalance"));
        assert!(json.contains("walletId"));
        let back: FinanceData = serde_json::from_str(&json).unwrap();
        assert_eq!(back, valid_data());
    }
}
