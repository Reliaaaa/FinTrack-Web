//! Opt-in end-to-end check against a local Next.js + PostgreSQL fixture.
//!
//! Uses a pre-created synthetic credential account and restores its original snapshot.
//! Never point this test at a hosted service or a real account.

use fintrack::{auth::AuthClient, model::Entry, storage::initial_data, web_data};

struct LogoutGuard<'a>(&'a mut AuthClient);

impl Drop for LogoutGuard<'_> {
    fn drop(&mut self) {
        let _ = self.0.logout();
    }
}

#[test]
#[ignore = "requires a local Next.js/PostgreSQL instance and a synthetic .test user"]
fn local_account_round_trip_and_logout() {
    let origin = std::env::var("FINTRACK_TEST_AUTH_ORIGIN")
        .expect("set FINTRACK_TEST_AUTH_ORIGIN to a local loopback origin");
    let email = std::env::var("FINTRACK_TEST_AUTH_EMAIL")
        .expect("set FINTRACK_TEST_AUTH_EMAIL to the synthetic account address");
    let password = std::env::var("FINTRACK_TEST_AUTH_PASSWORD")
        .expect("set FINTRACK_TEST_AUTH_PASSWORD for the synthetic account");

    let parsed = reqwest::Url::parse(&origin).expect("local auth origin must be a URL");
    assert_eq!(
        parsed.scheme(),
        "http",
        "integration test must use local HTTP"
    );
    assert!(
        matches!(parsed.host_str(), Some("localhost" | "127.0.0.1")),
        "integration test is restricted to localhost or 127.0.0.1"
    );
    assert!(
        email.to_ascii_lowercase().ends_with(".test"),
        "integration test requires a synthetic email in the reserved .test domain"
    );

    let mut client = AuthClient::new(&origin).expect("loopback origin must be accepted");
    let guard = LogoutGuard(&mut client);
    let operation = (|| -> Result<(), String> {
        let session = guard.0.login(&email, &password)?;
        if !session.email.eq_ignore_ascii_case(&email) {
            return Err("Local API returned a different synthetic account.".into());
        }

        let before = guard.0.fetch_data()?;
        let expected_before = web_data::to_web(&before.data)?;
        let mut changed = initial_data();
        changed.name = "RC1 synthetic HTTP integration".into();
        let wallet_id = changed
            .wallets
            .first()
            .map(|wallet| wallet.id.clone())
            .ok_or_else(|| "Synthetic fixture has no default wallet.".to_string())?;
        let entry_id = format!("rc1-http-test-{}", std::process::id());
        changed.entries.push(Entry {
            id: entry_id.clone(),
            kind: fintrack::model::EntryKind::Expense,
            amount: 1_234,
            wallet_id,
            target_wallet_id: None,
            category: "Lainnya".into(),
            title: "Synthetic local API check".into(),
            note: Some("Temporary test fixture".into()),
            date: "2026-12-30".into(),
            receipt: None,
            web_receipt_empty: false,
            investment_grams_micros: None,
            investment_cost_basis: None,
            gold_movement: None,
            gold_source_wallet_id: None,
        });

        let updated_version = guard
            .0
            .put_data(&session.user_id, &before.version, &changed)?;
        let read_back = guard.0.fetch_data()?;
        if read_back.version != updated_version
            || !web_data::to_web(&read_back.data)?
                .get("entries")
                .and_then(serde_json::Value::as_array)
                .is_some_and(|entries| entries.iter().any(|entry| entry["id"] == entry_id))
        {
            return Err("Local API read-back did not contain the updated synthetic record.".into());
        }

        // Restore the fixture's starting snapshot so reruns leave the synthetic user unchanged.
        let restored_version =
            guard
                .0
                .put_data(&session.user_id, &read_back.version, &before.data)?;
        let restored = guard.0.fetch_data()?;
        if restored.version != restored_version
            || web_data::to_web(&restored.data)? != expected_before
        {
            return Err("Local API did not restore the synthetic account snapshot.".into());
        }
        Ok(())
    })();

    let logout = guard.0.logout();
    operation.and(logout).expect("local auth integration flow");
}
