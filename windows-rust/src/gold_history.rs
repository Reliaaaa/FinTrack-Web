//! Persistent audit trail for local gold holding changes.

use std::sync::atomic::{AtomicU64, Ordering};

use chrono::Local;

use crate::model::{FinanceData, GoldAction, GoldHistoryEntry, GoldPosition, MAX_GOLD_HISTORY};

static HISTORY_COUNTER: AtomicU64 = AtomicU64::new(1);

/// Appends a snapshot for a create, edit, or delete and retains the newest records.
pub fn record(data: &mut FinanceData, action: GoldAction, position: &GoldPosition) {
    let id = format!(
        "gold-history-{}-{}",
        Local::now().timestamp_millis(),
        HISTORY_COUNTER.fetch_add(1, Ordering::Relaxed)
    );
    data.gold_history.push(GoldHistoryEntry {
        id,
        position_id: position.id.clone(),
        action,
        at: Local::now().format("%Y-%m-%dT%H:%M:%S%:z").to_string(),
        name: position.name.clone(),
        grams_milli: position.grams_milli,
        cost_per_gram: position.cost_per_gram,
        quote_per_gram: position.quote_per_gram,
    });
    if data.gold_history.len() > MAX_GOLD_HISTORY {
        let remove = data.gold_history.len() - MAX_GOLD_HISTORY;
        data.gold_history.drain(..remove);
    }
}

pub fn newest_first(data: &FinanceData) -> impl Iterator<Item = &GoldHistoryEntry> {
    data.gold_history.iter().rev()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn position() -> GoldPosition {
        GoldPosition {
            id: "gold-1".into(),
            name: "Emas".into(),
            grams_milli: 1_500,
            cost_per_gram: 1_000_000,
            quote_per_gram: 1_200_000,
        }
    }

    #[test]
    fn history_persists_snapshots_in_reverse_chronology_and_caps_length() {
        let mut data = FinanceData::default();
        for _ in 0..(MAX_GOLD_HISTORY + 2) {
            record(&mut data, GoldAction::Updated, &position());
        }
        assert_eq!(data.gold_history.len(), MAX_GOLD_HISTORY);
        assert_eq!(newest_first(&data).next().unwrap().grams_milli, 1_500);
        let json = serde_json::to_string(&data).unwrap();
        let decoded: FinanceData = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.gold_history.len(), MAX_GOLD_HISTORY);
        assert_eq!(decoded.gold_history[0].position_id, "gold-1");
    }
}
