//! Fungsi keuangan murni (tanpa I/O). Jumlah dalam rupiah utuh (`i64`).

use chrono::{Datelike, Days, NaiveDate};
use std::collections::VecDeque;

use crate::model::{
    parse_date, Budget, Entry, EntryKind, FinanceData, Frequency, GoldMovementKind,
    InvestmentAsset, Recurring,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BudgetStatus {
    Ok,
    /// Terpakai >= 80% dari batas.
    Warning,
    /// Terpakai >= 100% dari batas.
    Over,
}

/// Saldo dompet = saldo awal + pemasukan - pengeluaran ± transfer.
/// Transfer keluar mengurangi dompet asal dan menambah dompet tujuan.
pub fn wallet_balance(data: &FinanceData, wallet_id: &str) -> i64 {
    let Some(wallet) = data.wallets.iter().find(|w| w.id == wallet_id) else {
        return 0;
    };
    let mut balance = wallet.opening_balance;
    for e in &data.entries {
        match e.kind {
            EntryKind::Income if e.wallet_id == wallet_id => {
                balance = balance.saturating_add(e.amount)
            }
            EntryKind::Expense if e.wallet_id == wallet_id => {
                balance = balance.saturating_sub(e.amount)
            }
            EntryKind::Transfer => {
                if e.wallet_id == wallet_id {
                    balance = balance.saturating_sub(e.amount);
                }
                if e.target_wallet_id.as_deref() == Some(wallet_id) {
                    balance = balance.saturating_add(e.amount);
                }
            }
            _ => {}
        }
    }
    balance
}

/// Total saldo seluruh dompet yang tidak diarsipkan.
pub fn net_worth(data: &FinanceData) -> i64 {
    let wallets = data
        .wallets
        .iter()
        .filter(|w| !w.archived)
        .map(|w| {
            if w.investment_asset == Some(InvestmentAsset::Gold) {
                gold_wallet_value(data, &w.id)
            } else {
                wallet_balance(data, &w.id)
            }
        })
        .fold(0i64, i64::saturating_add);
    wallets
}

pub fn gold_wallet_micrograms(data: &FinanceData, wallet_id: &str) -> i64 {
    let Some(wallet) = data
        .wallets
        .iter()
        .find(|w| w.id == wallet_id && w.investment_asset == Some(InvestmentAsset::Gold))
    else {
        return 0;
    };
    data.gold_movements
        .iter()
        .filter(|m| m.wallet_id == wallet_id)
        .fold(wallet.opening_gold_micros, |sum, movement| {
            match movement.kind {
                GoldMovementKind::Deposit => sum.saturating_add(movement.micrograms),
                GoldMovementKind::Withdrawal => sum.saturating_sub(movement.micrograms),
            }
        })
}

/// Manual quote in rupiah per gram; quantity is integer micrograms.
pub fn gold_wallet_value(data: &FinanceData, wallet_id: &str) -> i64 {
    let Some(wallet) = data.wallets.iter().find(|w| w.id == wallet_id) else {
        return 0;
    };
    let Some(quote) = wallet.gold_quote_per_gram else {
        return 0;
    };
    (i128::from(gold_wallet_micrograms(data, wallet_id)) * i128::from(quote) / 1_000_000)
        .clamp(0, i128::from(i64::MAX)) as i64
}

/// Returns remaining FIFO lots as (source label, micrograms, unit cost). Opening
/// units are oldest; each deposit is a distinct source. Withdrawals consume the
/// oldest remaining source, independent of optional IDR wallet metadata.
pub fn gold_fifo_lots(data: &FinanceData, wallet_id: &str) -> Vec<(String, i64, Option<i64>)> {
    let Some(wallet) = data.wallets.iter().find(|w| w.id == wallet_id) else {
        return vec![];
    };
    let mut events: Vec<_> = data
        .gold_movements
        .iter()
        .enumerate()
        .filter(|(_, m)| m.wallet_id == wallet_id)
        .collect();
    events.sort_by(|(ia, a), (ib, b)| a.date.cmp(&b.date).then(ia.cmp(ib)));
    let mut lots: VecDeque<(String, i64, Option<i64>)> = VecDeque::new();
    if wallet.opening_gold_micros > 0 {
        lots.push_back((
            "Saldo awal".into(),
            wallet.opening_gold_micros,
            wallet.gold_cost_per_gram,
        ));
    }
    for (_, movement) in events {
        match movement.kind {
            GoldMovementKind::Deposit => lots.push_back((
                movement
                    .funding_wallet_id
                    .clone()
                    .unwrap_or_else(|| format!("Setoran {}", movement.date)),
                movement.micrograms,
                wallet.gold_cost_per_gram,
            )),
            GoldMovementKind::Withdrawal => {
                let mut remaining = movement.micrograms;
                while remaining > 0 {
                    let Some(front) = lots.front_mut() else { break };
                    let taken = remaining.min(front.1);
                    front.1 -= taken;
                    remaining -= taken;
                    if front.1 == 0 {
                        lots.pop_front();
                    }
                }
            }
        }
    }
    let mut grouped: Vec<(String, i64, Option<i64>)> = Vec::new();
    for (source, grams, cost) in lots {
        if let Some(existing) = grouped
            .iter_mut()
            .find(|(label, basis, _)| *label == source && *basis > 0)
        {
            existing.1 = existing.1.saturating_add(grams);
        } else {
            grouped.push((source, grams, cost));
        }
    }
    grouped
}

pub fn gold_balance_after_movement(data: &FinanceData, movement_id: &str) -> Option<i64> {
    let movement = data
        .gold_movements
        .iter()
        .find(|movement| movement.id == movement_id)?;
    let wallet = data
        .wallets
        .iter()
        .find(|wallet| wallet.id == movement.wallet_id)?;
    let mut events: Vec<_> = data
        .gold_movements
        .iter()
        .enumerate()
        .filter(|(_, item)| item.wallet_id == movement.wallet_id)
        .collect();
    events.sort_by(|(ia, a), (ib, b)| a.date.cmp(&b.date).then(ia.cmp(ib)));
    let mut balance = wallet.opening_gold_micros;
    for (_, event) in events {
        match event.kind {
            GoldMovementKind::Deposit => balance = balance.saturating_add(event.micrograms),
            GoldMovementKind::Withdrawal => balance = balance.saturating_sub(event.micrograms),
        }
        if event.id == movement_id {
            return Some(balance);
        }
    }
    None
}

/// Total pemasukan pada bulan `YYYY-MM` (transfer tidak dihitung).
pub fn month_income(data: &FinanceData, month: &str) -> i64 {
    sum_month(data, month, EntryKind::Income)
}

/// Total pengeluaran pada bulan `YYYY-MM` (transfer tidak dihitung).
pub fn month_expense(data: &FinanceData, month: &str) -> i64 {
    sum_month(data, month, EntryKind::Expense)
}

/// Pemakaian anggaran: (terpakai, persen dibulatkan ke bawah, status).
/// Anggaran tanpa periode menghitung seluruh pengeluaran kategori tersebut.
pub fn budget_usage(data: &FinanceData, budget: &Budget) -> (i64, i64, BudgetStatus) {
    if budget.repeat_monthly {
        return budget_usage_for_month(
            data,
            budget,
            &chrono::Local::now().format("%Y-%m").to_string(),
        );
    }
    budget_usage_in_range(data, budget, None)
}

/// Monthly recurring budget usage, starting with the month containing startDate.
pub fn budget_usage_for_month(
    data: &FinanceData,
    budget: &Budget,
    month: &str,
) -> (i64, i64, BudgetStatus) {
    let start_month = budget.start_date.as_deref().and_then(|s| s.get(..7));
    if budget.repeat_monthly && start_month.is_some_and(|start| month < start) {
        return (0, 0, BudgetStatus::Ok);
    }
    budget_usage_in_range(data, budget, budget.repeat_monthly.then_some(month))
}

fn budget_usage_in_range(
    data: &FinanceData,
    budget: &Budget,
    repeat_month: Option<&str>,
) -> (i64, i64, BudgetStatus) {
    let spent: i64 = data
        .entries
        .iter()
        .filter(|e| e.kind == EntryKind::Expense && e.category == budget.category)
        .filter(|e| {
            if let Some(month) = repeat_month {
                in_month(&e.date, month)
            } else if let (Some(start), Some(end)) = (&budget.start_date, &budget.end_date) {
                parse_date(&e.date).is_some_and(|date| {
                    parse_date(start).is_some_and(|start| date >= start)
                        && parse_date(end).is_some_and(|end| date <= end)
                })
            } else {
                budget
                    .period
                    .as_deref()
                    .is_none_or(|p| in_month(&e.date, p))
            }
        })
        .map(|e| e.amount)
        .fold(0i64, i64::saturating_add);

    if budget.limit <= 0 {
        return (spent, 0, BudgetStatus::Ok);
    }
    let percent =
        ((i128::from(spent) * 100) / i128::from(budget.limit)).min(i128::from(i64::MAX)) as i64;
    let status = if spent >= budget.limit {
        BudgetStatus::Over
    } else if i128::from(spent) * 100 >= i128::from(budget.limit) * 80 {
        BudgetStatus::Warning
    } else {
        BudgetStatus::Ok
    };
    (spent, percent, status)
}

/// True when two budgets for the same category cover overlapping date intervals.
pub fn budget_ranges_overlap(a: &Budget, b: &Budget) -> bool {
    if a.repeat_monthly || b.repeat_monthly {
        let (start, _) = budget_date_bounds(if a.repeat_monthly { a } else { b });
        let (_, other_end) = budget_date_bounds(if a.repeat_monthly { b } else { a });
        return other_end >= start;
    }
    let (a_start, a_end) = budget_date_bounds(a);
    let (b_start, b_end) = budget_date_bounds(b);
    a_start <= b_end && b_start <= a_end
}

fn budget_date_bounds(budget: &Budget) -> (NaiveDate, NaiveDate) {
    if budget.repeat_monthly {
        return (
            budget
                .start_date
                .as_deref()
                .and_then(parse_date)
                .unwrap_or(NaiveDate::MIN),
            NaiveDate::MAX,
        );
    }
    if let (Some(start), Some(end)) = (&budget.start_date, &budget.end_date) {
        return (
            parse_date(start).unwrap_or(NaiveDate::MIN),
            parse_date(end).unwrap_or(NaiveDate::MAX),
        );
    }
    if let Some(period) = &budget.period {
        if let Some(start) = parse_date(&format!("{period}-01")) {
            let (year, month) = shift_month(start.year(), start.month(), 1);
            let end = NaiveDate::from_ymd_opt(year, month, 1)
                .and_then(|next| next.pred_opt())
                .unwrap_or(start);
            return (start, end);
        }
    }
    (NaiveDate::MIN, NaiveDate::MAX)
}

/// Arus kas 6 bulan terakhir (termasuk bulan `today`), urut kronologis.
/// Setiap item: (`YYYY-MM`, pemasukan, pengeluaran).
pub fn cashflow_6_months(data: &FinanceData, today: NaiveDate) -> Vec<(String, i64, i64)> {
    let (year, month) = (today.year(), today.month());
    (0..6)
        .rev()
        .map(|back: i32| {
            let (y, m) = shift_month(year, month, -back);
            let key = format!("{y:04}-{m:02}");
            let income = month_income(data, &key);
            let expense = month_expense(data, &key);
            (key, income, expense)
        })
        .collect()
}

/// Pengeluaran terbesar pada bulan `YYYY-MM`, maksimal `n` item (terbesar dulu).
pub fn top_expenses<'a>(data: &'a FinanceData, month: &str, n: usize) -> Vec<&'a Entry> {
    let mut items: Vec<&Entry> = data
        .entries
        .iter()
        .filter(|e| e.kind == EntryKind::Expense && in_month(&e.date, month))
        .collect();
    items.sort_by(|a, b| b.amount.cmp(&a.amount).then_with(|| a.date.cmp(&b.date)));
    items.truncate(n);
    items
}

/// Jadwal aktif yang jatuh tempo (`next_date <= today`), diurutkan tanggal.
pub fn recurring_due(data: &FinanceData, today: NaiveDate) -> Vec<&Recurring> {
    let mut due: Vec<&Recurring> = data
        .recurring
        .iter()
        .filter(|r| r.active && parse_date(&r.next_date).is_some_and(|d| d <= today))
        .collect();
    due.sort_by(|a, b| a.next_date.cmp(&b.next_date));
    due
}

/// Tanggal berikutnya. Bulanan/tahunan menjaga tanggal dengan clamp ke akhir bulan
/// (mis. 31 Jan -> 28/29 Feb).
pub fn advance_date(date: NaiveDate, frequency: Frequency) -> NaiveDate {
    match frequency {
        Frequency::Weekly => date.checked_add_days(Days::new(7)).unwrap_or(date),
        Frequency::Monthly => add_months(date, 1),
        Frequency::Yearly => add_months(date, 12),
    }
}

/// Advances a recurring item while retaining its original monthly/yearly anchor day.
pub fn advance_recurring_date(date: NaiveDate, frequency: Frequency, anchor_day: u32) -> NaiveDate {
    match frequency {
        Frequency::Weekly => advance_date(date, frequency),
        Frequency::Monthly => add_months_anchor(date, 1, anchor_day),
        Frequency::Yearly => add_months_anchor(date, 12, anchor_day),
    }
}

/// Mencatat satu jadwal berulang yang sudah jatuh tempo sebagai transaksi baru
/// (`entry_id` dari pemanggil), lalu memajukan `next_date`. Mengembalikan galat
/// bila jadwal tidak ada, tanggalnya rusak, atau belum jatuh tempo.
pub fn post_recurring(
    data: &mut FinanceData,
    recurring_id: &str,
    entry_id: String,
    today: NaiveDate,
) -> Result<(), String> {
    let r = data
        .recurring
        .iter_mut()
        .find(|r| r.id == recurring_id)
        .ok_or("Jadwal tidak ditemukan.")?;
    let due = parse_date(&r.next_date).ok_or("Tanggal jadwal rusak.")?;
    if due > today {
        return Err("Jadwal ini belum jatuh tempo.".into());
    }
    let kind = if r.kind == crate::model::RecurringKind::Income {
        EntryKind::Income
    } else {
        EntryKind::Expense
    };
    let anchor_day = r.anchor_day.unwrap_or(due.day());
    let entry = Entry {
        id: entry_id,
        kind,
        amount: r.amount,
        wallet_id: r.wallet_id.clone(),
        target_wallet_id: None,
        category: r.category.clone(),
        title: r.title.clone(),
        note: Some("Dicatat dari jadwal berulang".into()),
        date: due.format("%Y-%m-%d").to_string(),
        receipt: None,
        investment_grams_micros: None,
        investment_cost_basis: None,
        gold_movement: None,
        gold_source_wallet_id: None,
        web_receipt_empty: false,
    };
    r.anchor_day = Some(anchor_day);
    r.next_date = advance_recurring_date(due, r.frequency, anchor_day)
        .format("%Y-%m-%d")
        .to_string();
    data.entries.push(entry);
    Ok(())
}

/// Ekspor CSV dengan kolom: tanggal,jenis,kategori,judul,dompet,jumlah.
/// Untuk transfer, kolom dompet berisi "asal -> tujuan". Jumlah berupa angka utuh.
pub fn export_csv(data: &FinanceData) -> String {
    let mut out = String::from("tanggal,jenis,kategori,judul,dompet,jumlah\n");
    for e in &data.entries {
        let jenis = match e.kind {
            EntryKind::Income => "pemasukan",
            EntryKind::Expense => "pengeluaran",
            EntryKind::Transfer => "transfer",
        };
        let dompet = match e.kind {
            EntryKind::Transfer => format!(
                "{} -> {}",
                wallet_name(data, &e.wallet_id),
                wallet_name(data, e.target_wallet_id.as_deref().unwrap_or("-"))
            ),
            _ => wallet_name(data, &e.wallet_id),
        };
        let row = [
            e.date.as_str(),
            jenis,
            e.category.as_str(),
            e.title.as_str(),
            dompet.as_str(),
            &e.amount.to_string(),
        ]
        .map(csv_field)
        .join(",");
        out.push_str(&row);
        out.push('\n');
    }
    out
}

/// Format rupiah dengan pemisah ribuan titik: 1250000 -> "Rp 1.250.000".
pub fn format_rupiah(amount: i64) -> String {
    let digits = amount.unsigned_abs().to_string();
    let mut grouped = String::with_capacity(digits.len() + digits.len() / 3);
    for (i, ch) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            grouped.push('.');
        }
        grouped.push(ch);
    }
    if amount < 0 {
        format!("-Rp {grouped}")
    } else {
        format!("Rp {grouped}")
    }
}

fn in_month(date: &str, month: &str) -> bool {
    date.get(..7) == Some(month)
}

fn sum_month(data: &FinanceData, month: &str, kind: EntryKind) -> i64 {
    data.entries
        .iter()
        .filter(|e| e.kind == kind && in_month(&e.date, month))
        .map(|e| e.amount)
        .fold(0i64, i64::saturating_add)
}

fn wallet_name(data: &FinanceData, id: &str) -> String {
    data.wallets
        .iter()
        .find(|w| w.id == id)
        .map(|w| w.name.clone())
        .unwrap_or_else(|| id.to_string())
}

fn csv_field(s: &str) -> String {
    // Excel treats a quoted formula as executable too, so prefix dangerous text
    // cells before applying normal CSV quoting. Numeric amount cells are digits only.
    let safe = if s.trim_start().starts_with(['=', '+', '-', '@', '\t', '\r']) {
        format!("'{}", s)
    } else {
        s.to_string()
    };
    if safe.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", safe.replace('"', "\"\""))
    } else {
        safe
    }
}

/// Menggeser (tahun, bulan) sebanyak `delta` bulan.
fn shift_month(year: i32, month: u32, delta: i32) -> (i32, u32) {
    let idx = year * 12 + (month as i32 - 1) + delta;
    (idx.div_euclid(12), (idx.rem_euclid(12) + 1) as u32)
}

fn add_months(date: NaiveDate, months: i32) -> NaiveDate {
    let (y, m) = shift_month(date.year(), date.month(), months);
    let day = date.day().min(days_in_month(y, m));
    NaiveDate::from_ymd_opt(y, m, day).unwrap_or(date)
}

fn add_months_anchor(date: NaiveDate, months: i32, anchor_day: u32) -> NaiveDate {
    let (y, m) = shift_month(date.year(), date.month(), months);
    let day = anchor_day.clamp(1, 31).min(days_in_month(y, m));
    NaiveDate::from_ymd_opt(y, m, day).unwrap_or(date)
}

fn days_in_month(year: i32, month: u32) -> u32 {
    let (ny, nm) = if month == 12 {
        (year + 1, 1)
    } else {
        (year, month + 1)
    };
    NaiveDate::from_ymd_opt(ny, nm, 1)
        .and_then(|first_next| first_next.pred_opt())
        .map(|last| last.day())
        .unwrap_or(28)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{RecurringKind, Wallet, WalletKind};

    fn wallet(id: &str, opening: i64) -> Wallet {
        Wallet {
            id: id.into(),
            name: format!("Dompet {id}"),
            kind: WalletKind::Bank,
            opening_balance: opening,
            color: "#000000".into(),
            archived: false,
            web_archived_present: false,
            preferred_wallet_id: None,
            goal: None,
            investment_asset: None,
            opening_gold_micros: 0,
            gold_quote_per_gram: None,
            gold_cost_per_gram: None,
        }
    }

    fn entry(id: &str, kind: EntryKind, amount: i64, wallet_id: &str, date: &str) -> Entry {
        Entry {
            id: id.into(),
            kind,
            amount,
            wallet_id: wallet_id.into(),
            target_wallet_id: None,
            category: "Makan".into(),
            title: format!("Transaksi {id}"),
            note: None,
            date: date.into(),
            receipt: None,
            investment_grams_micros: None,
            investment_cost_basis: None,
            gold_movement: None,
            gold_source_wallet_id: None,
            web_receipt_empty: false,
        }
    }

    fn data_with(wallets: Vec<Wallet>, entries: Vec<Entry>) -> FinanceData {
        FinanceData {
            wallets,
            entries,
            budgets: vec![],
            recurring: vec![],
            name: "Tes".into(),
            categories: vec![],
            gold: vec![],
            gold_history: vec![],
            gold_movements: vec![],
        }
    }

    fn budget(limit: i64) -> Budget {
        Budget {
            id: "b1".into(),
            category: "Makan".into(),
            limit,
            title: None,
            period: Some("2026-12".into()),
            start_date: None,
            end_date: None,
            repeat_monthly: false,
        }
    }

    #[test]
    fn balance_includes_transfers() {
        let mut transfer = entry("t", EntryKind::Transfer, 300, "a", "2026-12-03");
        transfer.target_wallet_id = Some("b".into());
        let data = data_with(
            vec![wallet("a", 1000), wallet("b", 0)],
            vec![
                entry("i", EntryKind::Income, 500, "a", "2026-12-01"),
                entry("x", EntryKind::Expense, 200, "a", "2026-12-02"),
                transfer,
            ],
        );
        assert_eq!(wallet_balance(&data, "a"), 1000);
        assert_eq!(wallet_balance(&data, "b"), 300);
        assert_eq!(net_worth(&data), 1300);
        // Transfer tidak masuk pemasukan/pengeluaran bulanan.
        assert_eq!(month_income(&data, "2026-12"), 500);
        assert_eq!(month_expense(&data, "2026-12"), 200);
    }

    #[test]
    fn balance_and_monthly_totals_saturate_instead_of_overflowing() {
        let data = data_with(
            vec![wallet("a", i64::MAX)],
            vec![entry(
                "income",
                EntryKind::Income,
                i64::MAX,
                "a",
                "2026-12-01",
            )],
        );
        assert_eq!(wallet_balance(&data, "a"), i64::MAX);
        assert_eq!(month_income(&data, "2026-12"), i64::MAX);
    }

    #[test]
    fn csv_escapes_formula_cells_and_quotes() {
        assert_eq!(csv_field("=SUM(A1:A2)"), "'=SUM(A1:A2)");
        assert_eq!(csv_field("-danger,\"x\""), "\"'-danger,\"\"x\"\"\"");
        assert_eq!(csv_field("normal, text"), "\"normal, text\"");
    }

    #[test]
    fn budget_status_thresholds() {
        let data = data_with(
            vec![wallet("a", 0)],
            vec![entry("x", EntryKind::Expense, 79, "a", "2026-12-05")],
        );
        let (spent, pct, status) = budget_usage(&data, &budget(100));
        assert_eq!((spent, pct, status), (79, 79, BudgetStatus::Ok));

        let data = data_with(
            vec![wallet("a", 0)],
            vec![entry("x", EntryKind::Expense, 80, "a", "2026-12-05")],
        );
        let (_, pct, status) = budget_usage(&data, &budget(100));
        assert_eq!((pct, status), (80, BudgetStatus::Warning));

        let data = data_with(
            vec![wallet("a", 0)],
            vec![entry("x", EntryKind::Expense, 100, "a", "2026-12-05")],
        );
        let (_, pct, status) = budget_usage(&data, &budget(100));
        assert_eq!((pct, status), (100, BudgetStatus::Over));
    }

    #[test]
    fn budget_ignores_other_months() {
        let data = data_with(
            vec![wallet("a", 0)],
            vec![entry("x", EntryKind::Expense, 500, "a", "2026-11-30")],
        );
        let (spent, _, status) = budget_usage(&data, &budget(100));
        assert_eq!((spent, status), (0, BudgetStatus::Ok));
    }

    #[test]
    fn advance_monthly_clamps_to_end_of_month() {
        let d = NaiveDate::from_ymd_opt(2027, 1, 31).unwrap();
        assert_eq!(
            advance_date(d, Frequency::Monthly),
            NaiveDate::from_ymd_opt(2027, 2, 28).unwrap()
        );
        let d = NaiveDate::from_ymd_opt(2028, 1, 31).unwrap();
        assert_eq!(
            advance_date(d, Frequency::Monthly),
            NaiveDate::from_ymd_opt(2028, 2, 29).unwrap()
        );
    }

    #[test]
    fn recurring_monthly_preserves_original_anchor_day_after_february() {
        let january = NaiveDate::from_ymd_opt(2027, 1, 31).unwrap();
        let february = advance_recurring_date(january, Frequency::Monthly, 31);
        let march = advance_recurring_date(february, Frequency::Monthly, 31);
        assert_eq!(february, NaiveDate::from_ymd_opt(2027, 2, 28).unwrap());
        assert_eq!(march, NaiveDate::from_ymd_opt(2027, 3, 31).unwrap());
    }

    #[test]
    fn gold_wallet_micrograms_value_and_fifo_are_correct() {
        let data = FinanceData {
            wallets: vec![Wallet {
                id: "g".into(),
                name: "Emas".into(),
                kind: WalletKind::Investment,
                opening_balance: 0,
                color: "#000000".into(),
                archived: false,
                web_archived_present: false,
                preferred_wallet_id: None,
                goal: None,
                investment_asset: Some(InvestmentAsset::Gold),
                opening_gold_micros: 1_250_000,
                gold_quote_per_gram: Some(1_200_000),
                gold_cost_per_gram: Some(1_000_000),
            }],
            ..FinanceData::default()
        };
        assert_eq!(gold_wallet_micrograms(&data, "g"), 1_250_000);
        assert_eq!(gold_wallet_value(&data, "g"), 1_500_000);
        assert_eq!(net_worth(&data), 1_500_000);
    }

    #[test]
    fn custom_budget_range_is_inclusive_of_both_dates() {
        let data = data_with(
            vec![wallet("a", 0)],
            vec![
                entry("before", EntryKind::Expense, 10, "a", "2026-12-04"),
                entry("start", EntryKind::Expense, 20, "a", "2026-12-05"),
                entry("end", EntryKind::Expense, 30, "a", "2026-12-10"),
                entry("after", EntryKind::Expense, 40, "a", "2026-12-11"),
            ],
        );
        let budget = Budget {
            id: "b".into(),
            category: "Makan".into(),
            limit: 100,
            title: None,
            period: None,
            start_date: Some("2026-12-05".into()),
            end_date: Some("2026-12-10".into()),
            repeat_monthly: false,
        };
        assert_eq!(budget_usage(&data, &budget).0, 50);
    }

    #[test]
    fn budget_overlap_detects_custom_monthly_and_all_time_ranges() {
        let custom = Budget {
            id: "a".into(),
            category: "Makan".into(),
            limit: 100,
            title: None,
            period: None,
            start_date: Some("2026-12-10".into()),
            end_date: Some("2026-12-20".into()),
            repeat_monthly: false,
        };
        let month = Budget {
            id: "b".into(),
            category: "Makan".into(),
            limit: 100,
            title: None,
            period: Some("2026-12".into()),
            start_date: None,
            end_date: None,
            repeat_monthly: false,
        };
        let other_month = Budget {
            period: Some("2027-01".into()),
            ..month.clone()
        };
        let all_time = Budget {
            period: None,
            ..month.clone()
        };
        assert!(budget_ranges_overlap(&custom, &month));
        assert!(!budget_ranges_overlap(&custom, &other_month));
        assert!(budget_ranges_overlap(&custom, &all_time));
    }

    #[test]
    fn advance_yearly_and_weekly() {
        let d = NaiveDate::from_ymd_opt(2028, 2, 29).unwrap();
        assert_eq!(
            advance_date(d, Frequency::Yearly),
            NaiveDate::from_ymd_opt(2029, 2, 28).unwrap()
        );
        let d = NaiveDate::from_ymd_opt(2026, 12, 28).unwrap();
        assert_eq!(
            advance_date(d, Frequency::Weekly),
            NaiveDate::from_ymd_opt(2027, 1, 4).unwrap()
        );
    }

    #[test]
    fn format_rupiah_groups_thousands() {
        assert_eq!(format_rupiah(0), "Rp 0");
        assert_eq!(format_rupiah(999), "Rp 999");
        assert_eq!(format_rupiah(1_000), "Rp 1.000");
        assert_eq!(format_rupiah(1_250_000), "Rp 1.250.000");
        assert_eq!(format_rupiah(-5_000), "-Rp 5.000");
    }

    #[test]
    fn cashflow_returns_six_months_in_order() {
        let data = data_with(
            vec![wallet("a", 0)],
            vec![
                entry("i", EntryKind::Income, 100, "a", "2026-07-10"),
                entry("x", EntryKind::Expense, 40, "a", "2026-12-10"),
            ],
        );
        let today = NaiveDate::from_ymd_opt(2026, 12, 24).unwrap();
        let flow = cashflow_6_months(&data, today);
        let keys: Vec<&str> = flow.iter().map(|(k, _, _)| k.as_str()).collect();
        assert_eq!(
            keys,
            ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]
        );
        assert_eq!(flow[0], ("2026-07".to_string(), 100, 0));
        assert_eq!(flow[5], ("2026-12".to_string(), 0, 40));
    }

    #[test]
    fn csv_escapes_and_formats_rows() {
        let mut e = entry("x", EntryKind::Expense, 15_000, "a", "2026-12-01");
        e.title = "Nasi, \"goreng\"".into();
        let data = data_with(vec![wallet("a", 0)], vec![e]);
        let csv = export_csv(&data);
        assert_eq!(
            csv,
            "tanggal,jenis,kategori,judul,dompet,jumlah\n\
             2026-12-01,pengeluaran,Makan,\"Nasi, \"\"goreng\"\"\",Dompet a,15000\n"
        );
    }

    #[test]
    fn recurring_due_filters_active_and_past_dates() {
        let mut data = data_with(vec![wallet("a", 0)], vec![]);
        let base = Recurring {
            id: "r".into(),
            title: "Langganan".into(),
            kind: RecurringKind::Expense,
            amount: 10,
            wallet_id: "a".into(),
            category: "Langganan".into(),
            frequency: Frequency::Monthly,
            next_date: "2026-12-24".into(),
            anchor_day: Some(24),
            active: true,
        };
        let mut inactive = base.clone();
        inactive.id = "r2".into();
        inactive.active = false;
        let mut future = base.clone();
        future.id = "r3".into();
        future.next_date = "2027-01-01".into();
        data.recurring = vec![base, inactive, future];

        let today = NaiveDate::from_ymd_opt(2026, 12, 24).unwrap();
        let due = recurring_due(&data, today);
        assert_eq!(due.len(), 1);
        assert_eq!(due[0].id, "r");
    }

    #[test]
    fn post_recurring_creates_entry_and_advances_date() {
        let mut data = FinanceData::default();
        data.wallets.push(Wallet {
            id: "w".into(),
            name: "Bank".into(),
            kind: WalletKind::Bank,
            opening_balance: 0,
            color: "#000000".into(),
            archived: false,
            web_archived_present: false,
            preferred_wallet_id: None,
            goal: None,
            investment_asset: None,
            opening_gold_micros: 0,
            gold_quote_per_gram: None,
            gold_cost_per_gram: None,
        });
        data.recurring.push(Recurring {
            id: "r1".into(),
            title: "Listrik".into(),
            kind: RecurringKind::Expense,
            amount: 450_000,
            wallet_id: "w".into(),
            category: "Tagihan & Utilitas".into(),
            frequency: Frequency::Monthly,
            next_date: "2026-12-21".into(),
            anchor_day: Some(21),
            active: true,
        });
        let today = NaiveDate::from_ymd_opt(2026, 12, 24).unwrap();
        post_recurring(&mut data, "r1", "e-new".into(), today).unwrap();
        assert_eq!(data.entries.len(), 1);
        assert_eq!(data.entries[0].date, "2026-12-21");
        assert_eq!(data.entries[0].kind, EntryKind::Expense);
        assert_eq!(data.entries[0].amount, 450_000);
        assert_eq!(data.recurring[0].next_date, "2027-01-21");
        assert_eq!(crate::model::validate(&data), Ok(()));
    }

    #[test]
    fn post_recurring_rejects_future_missing_and_bad_dates() {
        let mut data = FinanceData::default();
        data.recurring.push(Recurring {
            id: "r1".into(),
            title: "Gaji".into(),
            kind: RecurringKind::Income,
            amount: 1,
            wallet_id: "w".into(),
            category: "Gaji".into(),
            frequency: Frequency::Yearly,
            next_date: "2027-02-01".into(),
            anchor_day: Some(1),
            active: true,
        });
        let today = NaiveDate::from_ymd_opt(2026, 12, 24).unwrap();
        assert!(post_recurring(&mut data, "r1", "e".into(), today)
            .unwrap_err()
            .contains("belum jatuh tempo"));
        assert!(post_recurring(&mut data, "nope", "e".into(), today)
            .unwrap_err()
            .contains("tidak ditemukan"));
        data.recurring[0].next_date = "bukan-tanggal".into();
        assert!(post_recurring(&mut data, "r1", "e".into(), today)
            .unwrap_err()
            .contains("rusak"));
        assert!(data.entries.is_empty());
    }
}
