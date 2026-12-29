use fintrack::finance::{gold_fifo_lots, gold_wallet_micrograms, net_worth, wallet_balance};
use fintrack::model::{
    validate, FinanceData, GoldMovement, GoldMovementKind, InvestmentAsset, Wallet, WalletKind,
};
use fintrack::storage::Store;

fn wallet(id: &str, kind: WalletKind, opening_balance: i64) -> Wallet {
    let is_gold = kind == WalletKind::Investment;
    Wallet {
        id: id.into(),
        name: id.into(),
        kind,
        opening_balance,
        color: "#22c55e".into(),
        archived: false,
        web_archived_present: false,
        preferred_wallet_id: None,
        goal: None,
        investment_asset: is_gold.then_some(InvestmentAsset::Gold),
        opening_gold_micros: if id == "gold-b" { 500_000 } else { 0 },
        gold_quote_per_gram: is_gold.then_some(2_000_000),
        gold_cost_per_gram: is_gold.then_some(1_500_000),
    }
}

fn movement(
    id: &str,
    wallet_id: &str,
    kind: GoldMovementKind,
    micrograms: i64,
    date: &str,
    funding_wallet_id: Option<&str>,
) -> GoldMovement {
    GoldMovement {
        id: id.into(),
        wallet_id: wallet_id.into(),
        kind,
        micrograms,
        date: date.into(),
        funding_wallet_id: funding_wallet_id.map(str::to_owned),
        destination_wallet_id: None,
        note: None,
    }
}

fn gold_data() -> FinanceData {
    FinanceData {
        wallets: vec![
            wallet("cash", WalletKind::Cash, 25_000),
            wallet("bank", WalletKind::Bank, 5_000),
            wallet("gold-a", WalletKind::Investment, 0),
            wallet("gold-b", WalletKind::Investment, 0),
        ],
        name: "Gold test".into(),
        ..FinanceData::default()
    }
}

#[test]
fn backdated_withdrawal_is_rejected_and_cannot_be_saved() {
    let mut data = gold_data();
    data.gold_movements.push(movement(
        "deposit-later",
        "gold-a",
        GoldMovementKind::Deposit,
        2_000_000,
        "2026-12-10",
        Some("cash"),
    ));
    data.gold_movements.push(movement(
        "withdraw-earlier",
        "gold-a",
        GoldMovementKind::Withdrawal,
        1_000_000,
        "2026-12-01",
        None,
    ));

    assert!(validate(&data).is_err());
    let mut store = Store::open_in_memory().unwrap();
    let (before, revision) = store.load().unwrap();
    assert!(store.save(&data, revision).is_err());
    assert_eq!(store.load().unwrap(), (before, revision));
}

#[test]
fn fifo_partial_withdrawal_keeps_two_wallet_balances_and_cash_untouched() {
    let mut data = gold_data();
    data.wallets[2].opening_gold_micros = 1_000_000;
    data.gold_movements.extend([
        movement(
            "deposit-first",
            "gold-a",
            GoldMovementKind::Deposit,
            2_000_000,
            "2026-12-01",
            Some("bank"),
        ),
        movement(
            "deposit-second",
            "gold-a",
            GoldMovementKind::Deposit,
            3_000_000,
            "2026-12-02",
            Some("cash"),
        ),
        movement(
            "withdraw-partial",
            "gold-a",
            GoldMovementKind::Withdrawal,
            2_500_000,
            "2026-12-03",
            None,
        ),
        movement(
            "deposit-other-wallet",
            "gold-b",
            GoldMovementKind::Deposit,
            250_000,
            "2026-12-03",
            Some("cash"),
        ),
    ]);
    assert_eq!(validate(&data), Ok(()));

    let cash_before = wallet_balance(&data, "cash");
    assert_eq!(cash_before, 25_000);
    assert_eq!(gold_wallet_micrograms(&data, "gold-a"), 3_500_000);
    assert_eq!(gold_wallet_micrograms(&data, "gold-b"), 750_000);
    assert_eq!(
        gold_fifo_lots(&data, "gold-a"),
        vec![
            ("bank".into(), 500_000, Some(1_500_000)),
            ("cash".into(), 3_000_000, Some(1_500_000)),
        ]
    );
    assert_eq!(wallet_balance(&data, "cash"), cash_before);
    assert_eq!(net_worth(&data), 30_000 + 3_500_000 * 2 + 750_000 * 2);
}

#[test]
fn reimporting_v3_backup_does_not_scale_gold_again() {
    let mut first = Store::open_in_memory().unwrap();
    let (mut data, revision) = first.load().unwrap();
    data.wallets.push(Wallet {
        id: "gold-v3".into(),
        name: "Gold v3".into(),
        kind: WalletKind::Investment,
        opening_balance: 0,
        color: "#d9a441".into(),
        archived: false,
        web_archived_present: false,
        preferred_wallet_id: None,
        goal: None,
        investment_asset: Some(InvestmentAsset::Gold),
        opening_gold_micros: 1_234_567,
        gold_quote_per_gram: Some(1_100_000),
        gold_cost_per_gram: Some(1_000_000),
    });
    first.save(&data, revision).unwrap();
    let backup = first.export_json().unwrap();

    let mut restored = Store::open_in_memory().unwrap();
    restored.import_json(&backup, 1).unwrap();
    let (round_trip, _) = restored.load().unwrap();
    let wallet = round_trip
        .wallets
        .iter()
        .find(|wallet| wallet.id == "gold-v3")
        .unwrap();
    assert_eq!(wallet.opening_gold_micros, 1_234_567);
    assert!(round_trip.gold.is_empty());
}
