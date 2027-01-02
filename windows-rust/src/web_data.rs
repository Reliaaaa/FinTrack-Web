//! Lossless translation between FinTrack Web snapshots/backups and native data.
//! Local-only categories, legacy gold positions, and gold history stay in their
//! native fields; Web-owned fields are stored on their corresponding records.
use crate::model::{
    FinanceData, GoldMovement, GoldMovementKind, ReceiptAttachment, MAX_ATTACHMENT_BYTES,
    MAX_BUDGETS, MAX_ENTRIES, MAX_RECURRING, MAX_WALLETS,
};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde_json::{Map, Value};

const REPEAT_MONTHLY: i64 = 30;
const WEB_BACKUP_FORMAT: &str = "fintrack-web-backup";
const GOLD_DESTINATION_PREFIX: &str = "Dompet tujuan emas: ";

fn unsupported(message: &str) -> String {
    format!("Data Web belum dapat diproses dengan aman: {message}. Sinkronisasi/impor dihentikan agar data tidak hilang.")
}
fn only_keys(object: &Map<String, Value>, keys: &[&str], at: &str) -> Result<(), String> {
    if let Some(key) = object.keys().find(|key| !keys.contains(&key.as_str())) {
        return Err(unsupported(&format!("field {at}.{key} belum didukung")));
    }
    Ok(())
}
fn strip_nulls(value: &mut Value) {
    match value {
        Value::Object(o) => {
            o.retain(|_, v| !v.is_null());
            for v in o.values_mut() {
                strip_nulls(v);
            }
        }
        Value::Array(a) => {
            for v in a {
                strip_nulls(v);
            }
        }
        _ => {}
    }
}
fn web_len(value: &str) -> usize {
    // JavaScript String.length and Zod max() count UTF-16 code units.
    value.encode_utf16().count()
}

fn check_web_limits(d: &FinanceData) -> Result<(), String> {
    for (name, count, max) in [
        ("wallets", d.wallets.len(), MAX_WALLETS),
        ("entries", d.entries.len(), MAX_ENTRIES),
        ("budgets", d.budgets.len(), MAX_BUDGETS),
        ("recurring", d.recurring.len(), MAX_RECURRING),
    ] {
        if count > max {
            return Err(unsupported(&format!("jumlah {name} melebihi {max}")));
        }
    }
    if d.name.trim().is_empty() || web_len(&d.name) > 60 {
        return Err(unsupported("name tidak valid"));
    }
    for w in &d.wallets {
        if w.id.is_empty()
            || web_len(&w.id) > 100
            || w.name.trim().is_empty()
            || web_len(&w.name) > 100
            || w.opening_balance < 0
            || w.opening_balance > 1_000_000_000_000
            || w.goal.is_some_and(|x| x <= 0 || x > 1_000_000_000_000)
            || !valid_color(&w.color)
        {
            return Err(unsupported(&format!("wallet {} tidak valid", w.id)));
        }
        if w.investment_asset.is_some() && w.kind != crate::model::WalletKind::Investment {
            return Err(unsupported(
                "investmentAsset hanya berlaku untuk investment wallet",
            ));
        }
        if w.kind == crate::model::WalletKind::Investment && w.opening_balance != 0 {
            return Err(unsupported("openingBalance investment harus nol"));
        }
        if let Some(preferred) = w.preferred_wallet_id.as_deref() {
            if !d.wallets.iter().any(|candidate| {
                candidate.id == preferred
                    && matches!(
                        candidate.kind,
                        crate::model::WalletKind::Bank | crate::model::WalletKind::Ewallet
                    )
            }) {
                return Err(unsupported("preferredWalletId harus bank atau ewallet"));
            }
        }
    }
    for e in &d.entries {
        if e.id.is_empty()
            || web_len(&e.id) > 100
            || e.amount < 0
            || e.amount > 1_000_000_000_000
            || e.title.trim().is_empty()
            || e.category.trim().is_empty()
            || web_len(&e.title) > 100
            || web_len(&e.category) > 100
            || e.note.as_ref().is_some_and(|n| web_len(n) > 500)
            || !valid_date(&e.date)
        {
            return Err(unsupported(&format!("entry {} tidak valid", e.id)));
        }
        if e.investment_grams_micros
            .is_some_and(|n| n <= 0 || n > 1_000_000_000_000_000)
        {
            return Err(unsupported("investmentGrams di luar batas"));
        }
        if e.investment_cost_basis
            .is_some_and(|n| n <= 0 || n > 1_000_000_000_000)
        {
            return Err(unsupported("investmentCostBasis di luar batas"));
        }
        if e.receipt.is_some()
            && e.receipt
                .as_ref()
                .is_some_and(|r| r.data_hex.len() > 2_250_000)
        {
            return Err(unsupported("receipt melewati batas Web 1.500.000 karakter"));
        }
    }
    for b in &d.budgets {
        if b.id.is_empty()
            || web_len(&b.id) > 100
            || b.category.trim().is_empty()
            || web_len(&b.category) > 100
            || b.limit <= 0
            || b.limit > 1_000_000_000_000
        {
            return Err(unsupported("budget tidak valid"));
        }
        if b.period.as_deref().is_some_and(|p| {
            !crate::model::is_valid_month(p) || !("1900-01"..="2199-12").contains(&p)
        }) {
            return Err(unsupported("period budget di luar batas Web"));
        }
        if b.repeat_monthly
            && (b.start_date.is_none() || b.end_date.is_some() || b.period.is_some())
        {
            return Err(unsupported("monthly repeat budget tidak valid"));
        }
        match (&b.start_date, &b.end_date) {
            (Some(start), Some(end)) => {
                let start = crate::model::parse_date(start)
                    .ok_or_else(|| unsupported("startDate tidak valid"))?;
                let end = crate::model::parse_date(end)
                    .ok_or_else(|| unsupported("endDate tidak valid"))?;
                if end < start || (end - start).num_days() + 1 > 366 {
                    return Err(unsupported("rentang tanggal anggaran melebihi 366 hari"));
                }
            }
            (Some(_), None) | (None, Some(_)) if !b.repeat_monthly => {
                return Err(unsupported("rentang tanggal anggaran tidak berpasangan"))
            }
            _ => {}
        }
        if b.title
            .as_ref()
            .is_some_and(|s| s.trim().is_empty() || web_len(s) > 100)
        {
            return Err(unsupported("title budget tidak valid"));
        }
    }
    for e in &d.entries {
        let source = d.wallets.iter().find(|wallet| wallet.id == e.wallet_id);
        let target = e
            .target_wallet_id
            .as_deref()
            .and_then(|id| d.wallets.iter().find(|wallet| wallet.id == id));
        let source_gold = source.is_some_and(|wallet| {
            wallet.investment_asset == Some(crate::model::InvestmentAsset::Gold)
        });
        let target_gold = target.is_some_and(|wallet| {
            wallet.investment_asset == Some(crate::model::InvestmentAsset::Gold)
        });
        if e.gold_movement.is_some() {
            if e.kind != crate::model::EntryKind::Transfer
                || !source_gold
                || e.amount != 0
                || e.target_wallet_id.is_some()
                || e.investment_cost_basis.is_some()
                || e.investment_grams_micros.is_none_or(|grams| grams <= 0)
            {
                return Err(unsupported("goldMovement Web tidak valid"));
            }
            if e.gold_source_wallet_id.as_deref().is_some_and(|id| {
                e.gold_movement != Some(GoldMovementKind::Deposit)
                    || !d.wallets.iter().any(|wallet| {
                        wallet.id == id
                            && matches!(
                                wallet.kind,
                                crate::model::WalletKind::Bank
                                    | crate::model::WalletKind::Ewallet
                                    | crate::model::WalletKind::Cash
                            )
                    })
            }) {
                return Err(unsupported(
                    "goldSourceWalletId hanya valid untuk deposit dari funding wallet",
                ));
            }
        } else {
            if e.amount <= 0 || e.gold_source_wallet_id.is_some() {
                return Err(unsupported(
                    "nominal transaksi atau goldSourceWalletId tidak valid",
                ));
            }
            if (source_gold || target_gold)
                && (e.kind != crate::model::EntryKind::Transfer
                    || e.investment_grams_micros.is_none())
            {
                return Err(unsupported("transfer wallet emas wajib mencatat grams"));
            }
            if !source_gold
                && !target_gold
                && (e.investment_grams_micros.is_some() || e.investment_cost_basis.is_some())
            {
                return Err(unsupported("data grams hanya berlaku untuk transfer emas"));
            }
            if e.investment_cost_basis.is_some() && !source_gold {
                return Err(unsupported(
                    "investmentCostBasis hanya berlaku untuk penarikan emas",
                ));
            }
            if source.is_some_and(|wallet| wallet.kind == crate::model::WalletKind::Investment)
                && (e.kind != crate::model::EntryKind::Transfer
                    || !target.is_some_and(|wallet| {
                        matches!(
                            wallet.kind,
                            crate::model::WalletKind::Bank
                                | crate::model::WalletKind::Ewallet
                                | crate::model::WalletKind::Cash
                        )
                    }))
            {
                return Err(unsupported("tujuan penarikan investment tidak valid"));
            }
            if target.is_some_and(|wallet| wallet.kind == crate::model::WalletKind::Investment)
                && !source.is_some_and(|wallet| {
                    matches!(
                        wallet.kind,
                        crate::model::WalletKind::Bank
                            | crate::model::WalletKind::Ewallet
                            | crate::model::WalletKind::Cash
                    )
                })
            {
                return Err(unsupported("asal deposit investment tidak valid"));
            }
        }
    }
    for r in &d.recurring {
        if r.id.is_empty()
            || web_len(&r.id) > 100
            || r.title.trim().is_empty()
            || web_len(&r.title) > 100
            || r.category.trim().is_empty()
            || web_len(&r.category) > 100
            || r.amount > 1_000_000_000_000
            || !valid_date(&r.next_date)
        {
            return Err(unsupported(&format!(
                "recurring {} tidak valid untuk Web",
                r.id
            )));
        }
        if d.wallets
            .iter()
            .find(|w| w.id == r.wallet_id)
            .is_none_or(|w| w.kind == crate::model::WalletKind::Investment)
        {
            return Err(unsupported("recurring wallet tidak valid"));
        }
    }
    Ok(())
}
fn valid_color(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit())
}
fn valid_date(s: &str) -> bool {
    s.len() == 10 && chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d").is_ok()
}

pub fn from_web(value: Value) -> Result<FinanceData, String> {
    let mut root = value
        .as_object()
        .cloned()
        .ok_or_else(|| unsupported("snapshot harus berupa object"))?;
    only_keys(
        &root,
        &["wallets", "entries", "budgets", "recurring", "name"],
        "snapshot",
    )?;
    for key in ["wallets", "entries", "budgets", "recurring"] {
        if !root.get(key).is_some_and(Value::is_array) {
            return Err(unsupported(&format!("{key} harus berupa array")));
        }
    }
    let mut withdrawal_destinations = std::collections::HashMap::<String, String>::new();
    for (collection, allowed) in [
        (
            "wallets",
            &[
                "id",
                "name",
                "type",
                "openingBalance",
                "color",
                "archived",
                "goal",
                "investmentAsset",
                "preferredWalletId",
            ][..],
        ),
        (
            "entries",
            &[
                "id",
                "type",
                "amount",
                "walletId",
                "targetWalletId",
                "category",
                "title",
                "note",
                "date",
                "receipt",
                "investmentGrams",
                "investmentCostBasis",
                "goldMovement",
                "goldSourceWalletId",
            ][..],
        ),
        (
            "budgets",
            &[
                "id",
                "category",
                "limit",
                "title",
                "period",
                "startDate",
                "endDate",
                "repeatEveryDays",
            ][..],
        ),
        (
            "recurring",
            &[
                "id",
                "title",
                "type",
                "amount",
                "walletId",
                "category",
                "frequency",
                "nextDate",
                "anchorDay",
                "active",
            ][..],
        ),
    ] {
        for (i, item) in root
            .get_mut(collection)
            .and_then(Value::as_array_mut)
            .unwrap()
            .iter_mut()
            .enumerate()
        {
            strip_nulls(item);
            let o = item
                .as_object_mut()
                .ok_or_else(|| unsupported(&format!("{collection}[{i}] harus object")))?;
            only_keys(o, allowed, &format!("{collection}[{i}]"))?;
            if collection == "wallets" {
                o.insert(
                    "webArchivedPresent".into(),
                    Value::Bool(o.contains_key("archived")),
                );
            }
            if collection == "budgets" {
                if let Some(marker) = o.remove("repeatEveryDays") {
                    if marker.as_i64() != Some(REPEAT_MONTHLY) {
                        return Err(unsupported("repeatEveryDays hanya menerima marker 30"));
                    }
                    o.insert("repeatMonthly".into(), Value::Bool(true));
                }
            } else {
                let ty = o
                    .remove("type")
                    .ok_or_else(|| unsupported(&format!("{collection}[{i}].type wajib diisi")))?;
                o.insert("kind".into(), ty);
            }
            if collection == "entries" {
                if o.get("goldMovement").and_then(Value::as_str) == Some("withdrawal") {
                    if let Some(note) = o.get("note").and_then(Value::as_str) {
                        if let Some(rest) = note.strip_prefix(GOLD_DESTINATION_PREFIX) {
                            let (destination, user_note) =
                                rest.split_once('\n').unwrap_or((rest, ""));
                            if !destination.trim().is_empty() {
                                let id = o
                                    .get("id")
                                    .and_then(Value::as_str)
                                    .unwrap_or("")
                                    .to_string();
                                withdrawal_destinations.insert(id, destination.trim().to_string());
                            }
                            if user_note.is_empty() {
                                o.remove("note");
                            } else {
                                o.insert("note".into(), Value::String(user_note.into()));
                            }
                        }
                    }
                }
                if let Some(url) = o.remove("receipt") {
                    if url.as_str() == Some("") {
                        o.insert("webReceiptEmpty".into(), Value::Bool(true));
                    } else {
                        o.insert("receipt".into(), receipt_from_url(url)?);
                    }
                }
                if let Some(grams) = o.remove("investmentGrams") {
                    let f = grams
                        .as_f64()
                        .ok_or_else(|| unsupported("investmentGrams bukan angka"))?;
                    let micros = (f * 1_000_000.0).round();
                    if !f.is_finite()
                        || (f * 1_000_000.0 - micros).abs() > 1e-7
                        || micros < 1.0
                        || micros > 1_000_000_000_000_000.0
                    {
                        return Err(unsupported("investmentGrams tidak presisi enam desimal"));
                    }
                    o.insert("investmentGramsMicros".into(), Value::from(micros as i64));
                }
            }
        }
    }
    let mut data: FinanceData = serde_json::from_value(Value::Object(root))
        .map_err(|e| unsupported(&format!("skema field: {e}")))?;
    check_web_limits(&data)?;
    data.gold_movements = data
        .entries
        .iter()
        .filter_map(|e| {
            e.gold_movement.map(|kind| GoldMovement {
                id: e.id.clone(),
                wallet_id: e.wallet_id.clone(),
                kind,
                micrograms: e.investment_grams_micros.unwrap_or_default(),
                date: e.date.clone(),
                funding_wallet_id: e.gold_source_wallet_id.clone(),
                destination_wallet_id: withdrawal_destinations.get(&e.id).cloned(),
                note: e.note.clone(),
            })
        })
        .collect();
    crate::model::validate(&data)
        .map_err(|e| unsupported(&format!("validasi data native: {e}")))?;
    Ok(data)
}

/// Preserve data that only exists on native devices when replacing a Web snapshot.
/// Web-backed entries, budgets, wallets, and recurring schedules still come from the snapshot.
pub fn merge_local_metadata(mut remote: FinanceData, local: &FinanceData) -> FinanceData {
    remote.categories = local.categories.clone();
    remote.gold = local.gold.clone();
    remote.gold_history = local.gold_history.clone();
    for wallet in &mut remote.wallets {
        if wallet.investment_asset == Some(crate::model::InvestmentAsset::Gold) {
            if let Some(old) = local
                .wallets
                .iter()
                .find(|old| old.id == wallet.id && old.investment_asset == wallet.investment_asset)
            {
                wallet.gold_quote_per_gram = old.gold_quote_per_gram;
                wallet.gold_cost_per_gram = old.gold_cost_per_gram;
            }
        }
    }
    // Web entries are authoritative for movement presence. Retain richer native
    // provenance fields only while the same movement still exists remotely.
    for movement in &mut remote.gold_movements {
        if let Some(old) = local
            .gold_movements
            .iter()
            .find(|old| old.id == movement.id)
        {
            movement.destination_wallet_id = old.destination_wallet_id.clone();
        }
    }
    remote
}
fn receipt_from_url(value: Value) -> Result<Value, String> {
    let url = value
        .as_str()
        .ok_or_else(|| unsupported("receipt harus berupa data URL"))?;
    let (mime, payload) = ["image/png", "image/jpeg", "image/webp"]
        .into_iter()
        .find_map(|m| {
            url.strip_prefix(&format!("data:{m};base64,"))
                .map(|p| (m, p))
        })
        .ok_or_else(|| unsupported("receipt hanya menerima PNG, JPEG, atau WebP base64"))?;
    let bytes = STANDARD
        .decode(payload)
        .map_err(|_| unsupported("receipt base64 rusak"))?;
    if bytes.is_empty() || bytes.len() > MAX_ATTACHMENT_BYTES {
        return Err(unsupported("receipt melewati batas ukuran"));
    }
    let ext = match mime {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        _ => "webp",
    };
    let rec = ReceiptAttachment {
        filename: format!("receipt.{ext}"),
        mime: mime.into(),
        data_hex: bytes.iter().map(|b| format!("{b:02x}")).collect(),
    };
    serde_json::to_value(rec).map_err(|_| unsupported("receipt gagal disimpan"))
}
fn receipt_to_url(receipt: &ReceiptAttachment) -> Result<String, String> {
    let mut bytes = Vec::with_capacity(receipt.data_hex.len() / 2);
    let b = receipt.data_hex.as_bytes();
    if b.len() % 2 != 0 || b.len() > MAX_ATTACHMENT_BYTES * 2 {
        return Err(unsupported("receipt native tidak valid"));
    }
    let (pairs, remainder) = b.as_chunks::<2>();
    if !remainder.is_empty() {
        return Err(unsupported("receipt native tidak valid"));
    }
    for pair in pairs {
        let s = std::str::from_utf8(pair).map_err(|_| unsupported("receipt native tidak valid"))?;
        bytes.push(u8::from_str_radix(s, 16).map_err(|_| unsupported("receipt native hex rusak"))?);
    }
    if !matches!(
        receipt.mime.as_str(),
        "image/png" | "image/jpeg" | "image/webp"
    ) {
        return Err(unsupported("receipt MIME tidak didukung"));
    }
    let url = format!("data:{};base64,{}", receipt.mime, STANDARD.encode(bytes));
    if url.len() > 1_500_000 {
        return Err(unsupported(
            "receipt native melewati batas Web 1.500.000 karakter",
        ));
    }
    Ok(url)
}

pub fn to_web(data: &FinanceData) -> Result<Value, String> {
    crate::model::validate(data).map_err(|e| unsupported(&format!("validasi native: {e}")))?;
    check_web_limits(data)?;
    let mut root = serde_json::to_value(data)
        .map_err(|_| unsupported("serialisasi"))?
        .as_object()
        .cloned()
        .ok_or_else(|| unsupported("snapshot"))?;
    for (collection, kindfield) in [
        ("wallets", "kind"),
        ("entries", "kind"),
        ("budgets", ""),
        ("recurring", "kind"),
    ] {
        let list = root
            .get_mut(collection)
            .and_then(Value::as_array_mut)
            .ok_or_else(|| unsupported(collection))?;
        for (i, item) in list.iter_mut().enumerate() {
            let o = item
                .as_object_mut()
                .ok_or_else(|| unsupported(collection))?;
            if collection == "wallets" {
                if o.get("investmentAsset")
                    .is_some_and(|v| v != "gold" && v != "money" && !v.is_null())
                {
                    return Err(unsupported("investmentAsset tidak didukung"));
                }
                for k in ["openingGoldMicros", "goldQuotePerGram", "goldCostPerGram"] {
                    o.remove(k);
                }
                if let Some(v) = o
                    .remove("investmentAsset")
                    .filter(|v| v == "gold" || v == "money")
                {
                    o.insert("investmentAsset".into(), v);
                }
                if o.get("preferredWalletId").is_some_and(Value::is_null) {
                    o.remove("preferredWalletId");
                }
                if !o
                    .get("webArchivedPresent")
                    .and_then(Value::as_bool)
                    .unwrap_or(false)
                    && o.get("archived").and_then(Value::as_bool) != Some(true)
                {
                    o.remove("archived");
                }
                o.remove("webArchivedPresent");
            } else if collection == "entries" {
                if let Some(movement) = data.gold_movements.iter().find(|m| {
                    m.id == o.get("id").and_then(Value::as_str).unwrap_or("")
                        && m.kind == crate::model::GoldMovementKind::Withdrawal
                }) {
                    if let Some(destination) = movement.destination_wallet_id.as_deref() {
                        let user_note = o.get("note").and_then(Value::as_str).unwrap_or("");
                        o.insert(
                            "note".into(),
                            Value::String(format!(
                                "{GOLD_DESTINATION_PREFIX}{destination}{}{}",
                                if user_note.is_empty() { "" } else { "\n" },
                                user_note
                            )),
                        );
                    }
                }
                let receipt_empty = o
                    .remove("webReceiptEmpty")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                if receipt_empty {
                    o.insert("receipt".into(), Value::String(String::new()));
                } else {
                    let r = o.remove("receipt").filter(|v| !v.is_null());
                    if let Some(r) = r {
                        let a: ReceiptAttachment =
                            serde_json::from_value(r).map_err(|_| unsupported("receipt schema"))?;
                        o.insert("receipt".into(), Value::String(receipt_to_url(&a)?));
                    }
                }
                let grams = o.remove("investmentGramsMicros").filter(|v| !v.is_null());
                if let Some(g) = grams {
                    let n = g
                        .as_i64()
                        .ok_or_else(|| unsupported("investment grams integer"))?;
                    if n <= 0 {
                        return Err(unsupported("investment grams invalid"));
                    }
                    o.insert(
                        "investmentGrams".into(),
                        Value::from(n as f64 / 1_000_000.0),
                    );
                }
                for (native, web) in [
                    ("investmentCostBasis", "investmentCostBasis"),
                    ("goldMovement", "goldMovement"),
                    ("goldSourceWalletId", "goldSourceWalletId"),
                ] {
                    if let Some(v) = o.remove(native).filter(|v| !v.is_null()) {
                        o.insert(web.into(), v);
                    }
                }
            }
            if collection == "budgets" {
                let repeat = o
                    .remove("repeatMonthly")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                if repeat {
                    o.insert("repeatEveryDays".into(), Value::from(REPEAT_MONTHLY));
                }
            }
            if !kindfield.is_empty() {
                let v = o
                    .remove(kindfield)
                    .ok_or_else(|| unsupported(&format!("{collection}[{i}].{kindfield}")))?;
                o.insert("type".into(), v);
            }
            o.retain(|_, v| !v.is_null());
        }
    }
    // Native opening holdings and movement rows have no direct snapshot field.
    // Project them as Web's established grams-only transfer records without pricing them.
    let mut generated = Vec::new();
    for wallet in &data.wallets {
        if wallet.investment_asset == Some(crate::model::InvestmentAsset::Gold)
            && wallet.opening_gold_micros > 0
        {
            generated.push(serde_json::json!({"id":format!("native-opening-gold-{}",wallet.id),"type":"transfer","amount":0,"walletId":wallet.id,"category":"Investasi","title":"Saldo awal emas","date":"1970-01-01","investmentGrams":wallet.opening_gold_micros as f64/1_000_000.0,"goldMovement":"deposit"}));
        }
    }
    for m in &data.gold_movements {
        if data
            .entries
            .iter()
            .any(|e| e.id == m.id && e.gold_movement == Some(m.kind))
        {
            continue;
        }
        let user_note = m.note.as_deref().unwrap_or("");
        let note = m
            .destination_wallet_id
            .as_deref()
            .filter(|_| m.kind == crate::model::GoldMovementKind::Withdrawal)
            .map(|destination| {
                format!(
                    "{GOLD_DESTINATION_PREFIX}{destination}{}{}",
                    if user_note.is_empty() { "" } else { "\n" },
                    user_note
                )
            })
            .or_else(|| m.note.clone());
        generated.push(serde_json::json!({"id":format!("native-gold-{}",m.id),"type":"transfer","amount":0,"walletId":m.wallet_id,"category":"Investasi","title":if m.kind==crate::model::GoldMovementKind::Deposit {"Setoran emas"} else {"Penarikan emas"},"date":m.date,"note":note,"investmentGrams":m.micrograms as f64/1_000_000.0,"goldMovement":match m.kind {crate::model::GoldMovementKind::Deposit=>"deposit",crate::model::GoldMovementKind::Withdrawal=>"withdrawal"},"goldSourceWalletId":m.funding_wallet_id}));
    }
    if let Some(entries) = root.get_mut("entries").and_then(Value::as_array_mut) {
        if entries.len().saturating_add(generated.len()) > MAX_ENTRIES {
            return Err(unsupported("native gold entries exceed Web entry limit"));
        }
        for item in &mut generated {
            strip_nulls(item);
        }
        entries.extend(generated);
    }
    root.retain(|k, _| {
        ["wallets", "entries", "budgets", "recurring", "name"].contains(&k.as_str())
    });
    Ok(Value::Object(root))
}

/// Parse a native JSON backup or the Web application's versioned backup wrapper.
pub fn import_web_backup(input: &[u8]) -> Result<FinanceData, String> {
    if input.len() > crate::model::MAX_BACKUP_BYTES {
        return Err(unsupported("backup terlalu besar"));
    }
    let v: Value =
        serde_json::from_slice(input).map_err(|e| unsupported(&format!("JSON backup: {e}")))?;
    if v.get("format").is_some() {
        only_keys(
            v.as_object()
                .ok_or_else(|| unsupported("backup harus object"))?,
            &["format", "version", "exportedAt", "theme", "data"],
            "backup",
        )?;
        if v.get("format").and_then(Value::as_str) != Some(WEB_BACKUP_FORMAT)
            || v.get("version").and_then(Value::as_i64) != Some(1)
            || !matches!(
                v.get("theme").and_then(Value::as_str),
                Some("light" | "dark")
            )
            || v.get("exportedAt").and_then(Value::as_str).is_none()
        {
            return Err(unsupported("Web backup format/version/theme"));
        }
        from_web(
            v.get("data")
                .cloned()
                .ok_or_else(|| unsupported("backup.data wajib ada"))?,
        )
    } else {
        from_web(v)
    }
}
pub fn export_web_backup(
    data: &FinanceData,
    theme: &str,
    exported_at: &str,
) -> Result<Vec<u8>, String> {
    if !matches!(theme, "light" | "dark")
        || chrono::DateTime::parse_from_rfc3339(exported_at).is_err()
    {
        return Err(unsupported("theme atau exportedAt backup tidak valid"));
    }
    let backup = serde_json::json!({"format":WEB_BACKUP_FORMAT,"version":1,"exportedAt":exported_at,"theme":theme,"data":to_web(data)?});
    let bytes =
        serde_json::to_vec_pretty(&backup).map_err(|_| unsupported("serialisasi backup"))?;
    if bytes.len() > crate::model::MAX_BACKUP_BYTES {
        return Err(unsupported("backup melewati batas ukuran"));
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn seed() -> Value {
        serde_json::json!({
            "name":"Budi",
            "wallets":[
                {"id":"bca","name":"Bank BCA Utama","type":"bank","openingBalance":31000000,"color":"#0f172a"},
                {"id":"gold","name":"Emas","type":"investment","openingBalance":0,"color":"#d9a441","investmentAsset":"gold","preferredWalletId":"bca"}
            ],
            "entries":[
                {"id":"e1","type":"expense","amount":1400000,"walletId":"bca","category":"Makanan & Minuman","title":"Belanja makan & kopi","date":"2026-06-03"},
                {"id":"g1","type":"transfer","amount":0,"walletId":"gold","category":"Investasi","title":"Setoran emas","date":"2026-06-04","investmentGrams":1.234567,"goldMovement":"deposit","goldSourceWalletId":"bca"},
                {"id":"r1","type":"expense","amount":25000,"walletId":"bca","category":"Lainnya","title":"Struk","date":"2026-06-05","receipt":"data:image/png;base64,iVBORw0KGgo="}
            ],
            "budgets":[{"id":"food","category":"Makanan & Minuman","limit":1500000,"startDate":"2026-06-01","repeatEveryDays":30}],
            "recurring":[{"id":"salary","title":"Gaji Bulanan","type":"income","amount":14500000,"walletId":"bca","category":"Gaji","frequency":"monthly","nextDate":"2026-07-01","anchorDay":1,"active":true}]
        })
    }
    #[test]
    fn web_seed_round_trips_without_web_field_loss() {
        let source = seed();
        let data = from_web(source.clone()).unwrap();
        let output = to_web(&data).unwrap();
        assert_eq!(output, source);
        assert_eq!(data.entries[1].investment_grams_micros, Some(1_234_567));
        assert!(data.budgets[0].repeat_monthly);
    }

    #[test]
    fn production_seed_snapshot_and_backup_round_trip() {
        // Mirrors `seedData(new Date(2026, 5, 15))` in web-ref/src/lib/finance.ts.
        let mut entries = vec![
            (
                "income",
                14_500_000,
                "bca",
                "Gaji",
                "Gaji Bulanan",
                "2026-06-01".into(),
            ),
            (
                "expense",
                1_400_000,
                "bca",
                "Makanan & Minuman",
                "Belanja makan & kopi",
                "2026-06-03".into(),
            ),
            (
                "expense",
                1_650_000,
                "bca",
                "Tagihan & Utilitas",
                "Listrik & internet",
                "2026-06-05".into(),
            ),
            (
                "expense",
                1_100_000,
                "gopay",
                "Belanja",
                "Belanja bulanan",
                "2026-06-07".into(),
            ),
            (
                "expense",
                650_000,
                "gopay",
                "Transportasi",
                "Transportasi & bensin",
                "2026-06-09".into(),
            ),
            (
                "expense",
                450_000,
                "bca",
                "Hiburan",
                "Hiburan akhir pekan",
                "2026-06-10".into(),
            ),
            (
                "expense",
                820_000,
                "bca",
                "Kesehatan",
                "Apotek dan pemeriksaan",
                "2026-06-11".into(),
            ),
            (
                "expense",
                750_000,
                "cash",
                "Pendidikan",
                "Buku dan kursus",
                "2026-06-12".into(),
            ),
            (
                "transfer",
                500_000,
                "bca",
                "Lainnya",
                "Top up GoPay",
                "2026-06-13".into(),
            ),
            (
                "expense",
                45_000,
                "gopay",
                "Makanan & Minuman",
                "Kopi Kenangan",
                "2026-06-14".into(),
            ),
        ];
        for (month, income, expense) in [
            ("2026-01", 12_400_000, 5_700_000),
            ("2026-02", 12_820_000, 5_870_000),
            ("2026-03", 13_240_000, 6_040_000),
            ("2026-04", 13_660_000, 6_210_000),
            ("2026-05", 14_080_000, 6_380_000),
        ] {
            entries.push((
                "income",
                income,
                "bca",
                "Gaji",
                "Gaji Bulanan",
                format!("{month}-01"),
            ));
            entries.push((
                "expense",
                expense,
                "bca",
                "Lainnya",
                "Pengeluaran bulanan",
                format!("{month}-15"),
            ));
        }
        let snapshot = serde_json::json!({
            "name":"Budi",
            "wallets":[
                {"id":"bca","name":"Bank BCA Utama","type":"bank","openingBalance":31000000,"color":"#0f172a"},
                {"id":"gopay","name":"GoPay & QRIS","type":"ewallet","openingBalance":2300000,"color":"#3b82f6"},
                {"id":"cash","name":"Tunai","type":"cash","openingBalance":1900000,"color":"#f59e0b"},
                {"id":"savings","name":"Tabungan","type":"bank","openingBalance":13200000,"color":"#10b981"}
            ],
            "entries":entries.iter().enumerate().map(|(index, (kind, amount, wallet, category, title, date))| {
                let mut entry = serde_json::json!({"id":format!("sample-{index}"),"type":kind,"amount":amount,"walletId":wallet,"category":category,"title":title,"date":date});
                if index == 8 { entry["targetWalletId"] = serde_json::json!("gopay"); }
                entry
            }).collect::<Vec<_>>(),
            "budgets":[
                {"id":"food","category":"Makanan & Minuman","limit":1500000,"period":"2026-06"},
                {"id":"transport","category":"Transportasi","limit":1000000,"period":"2026-06"},
                {"id":"utilities","category":"Tagihan & Utilitas","limit":1800000,"period":"2026-06"},
                {"id":"shopping","category":"Belanja","limit":2000000,"period":"2026-06"},
                {"id":"entertainment","category":"Hiburan","limit":1200000,"period":"2026-06"},
                {"id":"health","category":"Kesehatan","limit":1500000,"period":"2026-06"},
                {"id":"education","category":"Pendidikan","limit":1000000,"period":"2026-06"}
            ],
            "recurring":[
                {"id":"salary","title":"Gaji Bulanan","type":"income","amount":14500000,"walletId":"bca","category":"Gaji","frequency":"monthly","nextDate":"2026-07-01","active":true},
                {"id":"internet","title":"Internet rumah","type":"expense","amount":450000,"walletId":"bca","category":"Tagihan & Utilitas","frequency":"monthly","nextDate":"2026-06-20","active":true},
                {"id":"spotify","title":"Spotify Premium","type":"expense","amount":55000,"walletId":"gopay","category":"Hiburan","frequency":"monthly","nextDate":"2026-06-24","active":true}
            ]
        });
        assert_eq!(entries.len(), 20);
        let data = from_web(snapshot.clone()).unwrap();
        assert_eq!(to_web(&data).unwrap(), snapshot);
        let bytes = export_web_backup(&data, "light", "2026-06-15T12:00:00.000Z").unwrap();
        let restored = import_web_backup(&bytes).unwrap();
        assert_eq!(to_web(&restored).unwrap(), snapshot);
    }
    #[test]
    fn to_web_rejects_values_above_web_schema_limits() {
        let mut data = from_web(seed()).unwrap();
        data.recurring[0].amount = 1_000_000_000_001;
        assert!(to_web(&data).unwrap_err().contains("recurring"));

        data = from_web(seed()).unwrap();
        data.recurring[0].title = "x".repeat(101);
        assert!(to_web(&data).is_err());
        data = from_web(seed()).unwrap();
        data.recurring[0].category = "x".repeat(101);
        assert!(to_web(&data).is_err());
        data = from_web(seed()).unwrap();
        data.recurring[0].id = "x".repeat(101);
        assert!(to_web(&data).is_err());

        data = from_web(seed()).unwrap();
        data.budgets[0].id = "x".repeat(101);
        assert!(to_web(&data).is_err());
        data = from_web(seed()).unwrap();
        data.budgets[0].category = "x".repeat(101);
        assert!(to_web(&data).is_err());
    }

    #[test]
    fn web_string_limits_match_javascript_utf16_length() {
        let mut data = from_web(seed()).unwrap();
        data.recurring[0].title = "😀".repeat(51);
        assert!(to_web(&data).is_err());
    }

    #[test]
    fn web_backup_wrapper_round_trips() {
        let data = from_web(seed()).unwrap();
        let bytes = export_web_backup(&data, "dark", "2026-06-01T12:00:00.000Z").unwrap();
        let restored = import_web_backup(&bytes).unwrap();
        assert_eq!(to_web(&restored).unwrap(), to_web(&data).unwrap());
    }
    #[test]
    fn rejects_unknown_or_invalid_web_fields() {
        let mut v = seed();
        v["wallets"][0]["futureFeature"] = Value::Bool(true);
        assert!(from_web(v).unwrap_err().contains("futureFeature"));
        let mut v = seed();
        v["budgets"][0]["repeatEveryDays"] = Value::from(7);
        assert!(from_web(v).is_err());
        let mut v = seed();
        v["entries"][2]["receipt"] = Value::String("data:image/gif;base64,AAAA".into());
        assert!(from_web(v).is_err());
        assert!(from_web(Value::Array(vec![])).is_err());
    }

    #[test]
    fn empty_receipt_archived_presence_and_monthly_budget_survive_roundtrip() {
        let mut source = seed();
        source["wallets"][0]["archived"] = Value::Bool(false);
        source["entries"][0]["receipt"] = Value::String(String::new());
        let data = from_web(source.clone()).unwrap();
        assert!(data.wallets[0].web_archived_present);
        assert!(data.entries[0].web_receipt_empty);
        assert_eq!(to_web(&data).unwrap(), source);
        assert!(data.budgets[0].repeat_monthly);
    }

    #[test]
    fn withdrawal_destination_and_user_note_roundtrip_via_web_note_contract() {
        let mut source = seed();
        source["wallets"]
            .as_array_mut()
            .unwrap()
            .push(serde_json::json!({
                "id":"cash","name":"Tunai","type":"cash","openingBalance":0,"color":"#ffffff"
            }));
        source["entries"].as_array_mut().unwrap().push(serde_json::json!({
            "id":"withdrawal","type":"transfer","amount":0,"walletId":"gold",
            "category":"Investasi","title":"Tarik emas","date":"2026-06-06",
            "note":"Dompet tujuan emas: cash\ncatatan","investmentGrams":0.25,"goldMovement":"withdrawal"
        }));
        let data = from_web(source.clone()).unwrap();
        let movement = data
            .gold_movements
            .iter()
            .find(|m| m.id == "withdrawal")
            .unwrap();
        assert_eq!(movement.destination_wallet_id.as_deref(), Some("cash"));
        assert_eq!(
            data.entries.last().unwrap().note.as_deref(),
            Some("catatan")
        );
        assert_eq!(to_web(&data).unwrap(), source);
    }

    #[test]
    fn merge_keeps_only_local_metadata_and_never_resurrects_remote_deletions() {
        let mut local = from_web(seed()).unwrap();
        local.categories.push("Lokal saja".into());
        local.gold.push(crate::model::GoldPosition {
            id: "offline-gold".into(),
            name: "Keping".into(),
            grams_milli: 1000,
            cost_per_gram: 1_000_000,
            quote_per_gram: 1_100_000,
        });
        let mut remote_value = seed();
        remote_value["entries"] = Value::Array(vec![]);
        remote_value["wallets"] = Value::Array(vec![remote_value["wallets"][0].clone()]);
        let merged = merge_local_metadata(from_web(remote_value).unwrap(), &local);
        assert!(merged.categories.contains(&"Lokal saja".into()));
        assert_eq!(merged.gold[0].id, "offline-gold");
        assert!(merged.entries.is_empty());
        assert_eq!(merged.wallets.len(), 1);
        let output = to_web(&merged).unwrap();
        assert!(output["entries"].as_array().unwrap().is_empty());
    }

    #[test]
    fn store_roundtrip_keeps_native_gold_and_web_projection() {
        let mut data = from_web(seed()).unwrap();
        data.wallets[1].opening_gold_micros = 500_000;
        data.gold_movements[0].destination_wallet_id = None;
        let mut store = crate::storage::Store::open_in_memory().unwrap();
        let revision = store.load().unwrap().1;
        store.save(&data, revision).unwrap();
        let (loaded, _) = store.load().unwrap();
        assert_eq!(loaded, data);
        assert_eq!(
            from_web(to_web(&loaded).unwrap()).unwrap().wallets[1].opening_gold_micros,
            0
        );
        assert_eq!(
            crate::finance::gold_wallet_micrograms(
                &from_web(to_web(&loaded).unwrap()).unwrap(),
                "gold"
            ),
            1_734_567
        );
    }
}
