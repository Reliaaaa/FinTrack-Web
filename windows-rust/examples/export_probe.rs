use std::{fs, path::PathBuf};

use fintrack::exports;
use fintrack::model::{
    Entry, EntryKind, FinanceData, Frequency, Recurring, RecurringKind, Wallet, WalletKind,
};

fn main() {
    let out = std::env::args_os()
        .nth(1)
        .map(PathBuf::from)
        .expect("output directory");
    fs::create_dir_all(&out).unwrap();
    let data = FinanceData {
        name: "Export validation".into(),
        wallets: vec![Wallet {
            id: "wallet-1".into(),
            name: "Rekening".into(),
            kind: WalletKind::Bank,
            opening_balance: 0,
            color: "#375534".into(),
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
            id: "entry-1".into(),
            kind: EntryKind::Expense,
            amount: 125_000,
            wallet_id: "wallet-1".into(),
            target_wallet_id: None,
            category: "Konsumsi".into(),
            title: "Uji, ekspor".into(),
            note: Some("catatan; validasi".into()),
            date: "2026-12-10".into(),
            receipt: None,
            web_receipt_empty: false,
            investment_grams_micros: None,
            investment_cost_basis: None,
            gold_movement: None,
            gold_source_wallet_id: None,
        }],
        recurring: vec![Recurring {
            id: "rec-1".into(),
            title: "Tagihan bulanan".into(),
            kind: RecurringKind::Expense,
            amount: 45_000,
            wallet_id: "wallet-1".into(),
            category: "Utilitas".into(),
            frequency: Frequency::Monthly,
            next_date: "2026-12-31".into(),
            anchor_day: Some(31),
            active: true,
        }],
        ..FinanceData::default()
    };
    let pdf = exports::pdf(&data);
    let xlsx = exports::xlsx(&data);
    let ics = exports::ics(&data.recurring[0]);
    fs::write(out.join("probe.pdf"), pdf).unwrap();
    fs::write(out.join("probe.xlsx"), xlsx).unwrap();
    fs::write(out.join("probe.ics"), ics).unwrap();
}
