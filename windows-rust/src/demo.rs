//! Data contoh realistis untuk `--demo` (hanya dipakai bersama `--db`).
//!
//! Isinya: 3 dompet dan 1 simpanan (dengan target), 28 transaksi di 3 bulan
//! terakhir (termasuk transfer ke simpanan), 3 anggaran untuk bulan berjalan,
//! serta 3 tagihan dan 1 pemasukan berulang.

use chrono::{Datelike, Days, Months, NaiveDate};

use crate::model::{
    Budget, Entry, EntryKind, FinanceData, Frequency, Recurring, RecurringKind, Wallet, WalletKind,
};

const DATE_FMT: &str = "%Y-%m-%d";

/// Membangun data contoh relatif terhadap `today`.
pub fn sample_data(today: NaiveDate) -> FinanceData {
    let month_start = NaiveDate::from_ymd_opt(today.year(), today.month(), 1).unwrap_or(today);
    let month_key = month_start.format("%Y-%m").to_string();
    // `back` = berapa bulan ke belakang; `day` dibatasi 28 agar selalu valid.
    let date_at = |back: u32, day: u32| -> String {
        let base = month_start
            .checked_sub_months(Months::new(back))
            .unwrap_or(month_start);
        NaiveDate::from_ymd_opt(base.year(), base.month(), day.min(28))
            .unwrap_or(base)
            .format(DATE_FMT)
            .to_string()
    };

    let wallets = vec![
        Wallet {
            id: "demo-w-bca".into(),
            name: "Tabungan BCA".into(),
            kind: WalletKind::Bank,
            opening_balance: 8_500_000,
            color: "#375534".into(),
            archived: false,
            web_archived_present: false,
            preferred_wallet_id: None,
            goal: Some(20_000_000),
            investment_asset: None,
            opening_gold_micros: 0,
            gold_quote_per_gram: None,
            gold_cost_per_gram: None,
        },
        Wallet {
            id: "demo-w-gopay".into(),
            name: "GoPay".into(),
            kind: WalletKind::Ewallet,
            opening_balance: 3_500_000,
            color: "#3b82f6".into(),
            archived: false,
            web_archived_present: false,
            preferred_wallet_id: None,
            goal: None,
            investment_asset: None,
            opening_gold_micros: 0,
            gold_quote_per_gram: None,
            gold_cost_per_gram: None,
        },
        Wallet {
            id: "demo-w-tunai".into(),
            name: "Dompet Tunai".into(),
            kind: WalletKind::Cash,
            opening_balance: 750_000,
            color: "#eab308".into(),
            archived: false,
            web_archived_present: false,
            preferred_wallet_id: None,
            goal: None,
            investment_asset: None,
            opening_gold_micros: 0,
            gold_quote_per_gram: None,
            gold_cost_per_gram: None,
        },
        Wallet {
            id: "demo-w-dana".into(),
            name: "Dana Darurat".into(),
            kind: WalletKind::Investment,
            opening_balance: 0,
            color: "#6b9071".into(),
            archived: false,
            web_archived_present: false,
            preferred_wallet_id: None,
            goal: Some(10_000_000),
            investment_asset: None,
            opening_gold_micros: 0,
            gold_quote_per_gram: None,
            gold_cost_per_gram: None,
        },
        Wallet {
            id: "demo-gold-001".into(),
            name: "Emas 2,5 gram".into(),
            kind: WalletKind::Investment,
            opening_balance: 0,
            color: "#d9a441".into(),
            archived: false,
            web_archived_present: false,
            preferred_wallet_id: None,
            goal: None,
            investment_asset: Some(crate::model::InvestmentAsset::Gold),
            opening_gold_micros: 2_500_000,
            gold_quote_per_gram: Some(1_320_000),
            gold_cost_per_gram: Some(1_250_000),
        },
    ];
    let bca = "demo-w-bca";
    let dana = "demo-w-dana";
    let gopay = "demo-w-gopay";
    let tunai = "demo-w-tunai";

    // (kind, jumlah, dompet, dompet tujuan, kategori, judul, back, hari)
    type Row = (
        EntryKind,
        i64,
        &'static str,
        Option<&'static str>,
        &'static str,
        &'static str,
        u32,
        u32,
    );
    let rows: [Row; 28] = [
        // Bulan ini
        (
            EntryKind::Income,
            12_000_000,
            bca,
            None,
            "Gaji",
            "Gaji bulanan",
            0,
            1,
        ),
        (
            EntryKind::Expense,
            350_000,
            tunai,
            None,
            "Makan",
            "Belanja pasar",
            0,
            3,
        ),
        (
            EntryKind::Expense,
            850_000,
            bca,
            None,
            "Belanja",
            "Belanja bulanan",
            0,
            4,
        ),
        (
            EntryKind::Expense,
            250_000,
            tunai,
            None,
            "Transportasi",
            "Isi bensin",
            0,
            5,
        ),
        (
            EntryKind::Transfer,
            500_000,
            bca,
            Some(tunai),
            "Transfer",
            "Tarik tunai",
            0,
            2,
        ),
        (
            EntryKind::Expense,
            480_000,
            gopay,
            None,
            "Makan",
            "Makan bersama keluarga",
            0,
            8,
        ),
        (
            EntryKind::Expense,
            120_000,
            gopay,
            None,
            "Hiburan",
            "Nonton bioskop",
            0,
            10,
        ),
        (
            EntryKind::Expense,
            520_000,
            bca,
            None,
            "Makan",
            "Makan di restoran",
            0,
            12,
        ),
        (
            EntryKind::Expense,
            180_000,
            gopay,
            None,
            "Transportasi",
            "Tol dan parkir",
            0,
            17,
        ),
        (
            EntryKind::Expense,
            400_000,
            gopay,
            None,
            "Makan",
            "Pesan makanan",
            0,
            15,
        ),
        (
            EntryKind::Expense,
            420_000,
            gopay,
            None,
            "Transportasi",
            "Ojek online bulanan",
            0,
            19,
        ),
        // Bulan lalu
        (
            EntryKind::Income,
            12_000_000,
            bca,
            None,
            "Gaji",
            "Gaji bulanan",
            1,
            25,
        ),
        (
            EntryKind::Income,
            1_500_000,
            bca,
            None,
            "Freelance",
            "Desain logo klien",
            1,
            14,
        ),
        (
            EntryKind::Expense,
            1_200_000,
            bca,
            None,
            "Tempat tinggal",
            "Sewa kos",
            1,
            2,
        ),
        (
            EntryKind::Expense,
            900_000,
            bca,
            None,
            "Makan",
            "Belanja pasar",
            1,
            6,
        ),
        (
            EntryKind::Expense,
            300_000,
            tunai,
            None,
            "Makan",
            "Makan siang kantor",
            1,
            11,
        ),
        (
            EntryKind::Expense,
            650_000,
            bca,
            None,
            "Belanja",
            "Belanja bulanan",
            1,
            18,
        ),
        (
            EntryKind::Expense,
            300_000,
            gopay,
            None,
            "Transportasi",
            "Bensin dan parkir",
            1,
            9,
        ),
        (
            EntryKind::Expense,
            750_000,
            gopay,
            None,
            "Hiburan",
            "Liburan akhir pekan",
            1,
            21,
        ),
        (
            EntryKind::Transfer,
            1_000_000,
            bca,
            Some(gopay),
            "Transfer",
            "Isi saldo GoPay",
            1,
            27,
        ),
        // Dua bulan lalu
        (
            EntryKind::Income,
            12_000_000,
            bca,
            None,
            "Gaji",
            "Gaji bulanan",
            2,
            25,
        ),
        (
            EntryKind::Expense,
            1_100_000,
            bca,
            None,
            "Tempat tinggal",
            "Sewa kos",
            2,
            2,
        ),
        (
            EntryKind::Expense,
            1_050_000,
            bca,
            None,
            "Belanja",
            "Belanja bulanan",
            2,
            8,
        ),
        (
            EntryKind::Expense,
            700_000,
            gopay,
            None,
            "Makan",
            "Makan bersama",
            2,
            13,
        ),
        (
            EntryKind::Expense,
            200_000,
            tunai,
            None,
            "Transportasi",
            "Isi bensin",
            2,
            20,
        ),
        (
            EntryKind::Expense,
            450_000,
            gopay,
            None,
            "Hiburan",
            "Liburan singkat",
            2,
            26,
        ),
        // Setoran ke simpanan (transfer dari BCA)
        (
            EntryKind::Transfer,
            2_000_000,
            bca,
            Some(dana),
            "Transfer",
            "Setoran simpanan",
            0,
            9,
        ),
        (
            EntryKind::Transfer,
            1_000_000,
            bca,
            Some(dana),
            "Transfer",
            "Setoran simpanan",
            1,
            9,
        ),
    ];

    let entries: Vec<Entry> = rows
        .iter()
        .enumerate()
        .map(
            |(i, &(kind, amount, wallet, target, category, title, back, day))| Entry {
                id: format!("demo-e{:02}", i + 1),
                kind,
                amount,
                wallet_id: wallet.into(),
                target_wallet_id: target.map(str::to_string),
                category: category.into(),
                title: title.into(),
                note: None,
                date: date_at(back, day),
                receipt: None,
                investment_grams_micros: None,
                investment_cost_basis: None,
                gold_movement: None,
                gold_source_wallet_id: None,
                web_receipt_empty: false,
            },
        )
        .collect();

    let budgets = vec![
        Budget {
            id: "demo-b-makan".into(),
            category: "Makan".into(),
            limit: 2_000_000,
            title: None,
            period: Some(month_key.clone()),
            start_date: None,
            end_date: None,
            repeat_monthly: false,
        },
        Budget {
            id: "demo-b-transport".into(),
            category: "Transportasi".into(),
            limit: 800_000,
            title: Some("Transport harian".into()),
            period: Some(month_key.clone()),
            start_date: None,
            end_date: None,
            repeat_monthly: false,
        },
        Budget {
            id: "demo-b-hiburan".into(),
            category: "Hiburan".into(),
            limit: 500_000,
            title: None,
            period: Some(month_key),
            start_date: None,
            end_date: None,
            repeat_monthly: false,
        },
    ];

    let today_plus = |days: u64| today.checked_add_days(Days::new(days)).unwrap_or(today);
    let recurring = vec![
        Recurring {
            id: "demo-r-listrik".into(),
            title: "Listrik PLN".into(),
            kind: RecurringKind::Expense,
            amount: 450_000,
            wallet_id: bca.into(),
            category: "Tagihan".into(),
            frequency: Frequency::Monthly,
            // Sudah jatuh tempo 3 hari lalu.
            next_date: today
                .checked_sub_days(Days::new(3))
                .unwrap_or(today)
                .format(DATE_FMT)
                .to_string(),
            anchor_day: None,
            active: true,
        },
        Recurring {
            id: "demo-r-streaming".into(),
            title: "Langganan streaming".into(),
            kind: RecurringKind::Expense,
            amount: 186_000,
            wallet_id: gopay.into(),
            category: "Hiburan".into(),
            frequency: Frequency::Monthly,
            next_date: today_plus(7).format(DATE_FMT).to_string(),
            anchor_day: None,
            active: true,
        },
        Recurring {
            id: "demo-r-gaji".into(),
            title: "Gaji bulanan".into(),
            kind: RecurringKind::Income,
            amount: 12_000_000,
            wallet_id: bca.into(),
            category: "Gaji".into(),
            frequency: Frequency::Monthly,
            next_date: today_plus(6).format(DATE_FMT).to_string(),
            anchor_day: None,
            active: true,
        },
        Recurring {
            id: "demo-r-asuransi".into(),
            title: "Asuransi kesehatan".into(),
            kind: RecurringKind::Expense,
            amount: 350_000,
            wallet_id: bca.into(),
            category: "Tagihan & Utilitas".into(),
            frequency: Frequency::Monthly,
            next_date: today_plus(12).format(DATE_FMT).to_string(),
            anchor_day: None,
            active: true,
        },
    ];

    FinanceData {
        wallets,
        entries,
        budgets,
        recurring,
        name: "Keuangan Demo".into(),
        categories: vec!["Langganan".into()],
        gold: Vec::new(),
        gold_history: Vec::new(),
        gold_movements: Vec::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::validate;

    #[test]
    fn sample_data_is_valid_and_realistic() {
        let today = NaiveDate::from_ymd_opt(2026, 12, 24).unwrap();
        let data = sample_data(today);
        assert_eq!(validate(&data), Ok(()));
        assert_eq!(data.wallets.len(), 5);
        assert_eq!(
            data.wallets
                .iter()
                .filter(
                    |wallet| wallet.investment_asset == Some(crate::model::InvestmentAsset::Gold)
                )
                .count(),
            1
        );
        assert!(data
            .wallets
            .iter()
            .any(|w| w.kind == WalletKind::Investment && w.goal.is_some()));
        assert_eq!(data.budgets.len(), 3);
        assert_eq!(data.recurring.len(), 4);
        assert!(data
            .recurring
            .iter()
            .any(|r| r.kind == RecurringKind::Income));
        assert!((20..=32).contains(&data.entries.len()));

        let keys = ["2026-10", "2026-11", "2026-12"];
        assert!(data.entries.iter().all(|e| keys.contains(&&e.date[..7])));
    }

    #[test]
    fn sample_data_is_valid_for_any_day_of_month() {
        for day in [1u32, 15, 28, 31] {
            let today = NaiveDate::from_ymd_opt(2027, 1, day).unwrap();
            assert_eq!(validate(&sample_data(today)), Ok(()), "hari {day}");
        }
    }
}
