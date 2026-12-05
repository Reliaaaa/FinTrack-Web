#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Debug, Serialize)]
struct SavedState {
    revision: i64,
    data: serde_json::Value,
}

fn database(app: &AppHandle) -> Result<Connection, String> {
    let directory: PathBuf = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let connection =
        Connection::open(directory.join("fintrack.sqlite3")).map_err(|e| e.to_string())?;
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS finance_state (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            revision INTEGER NOT NULL CHECK (revision > 0),
            data TEXT NOT NULL
        );",
        )
        .map_err(|e| e.to_string())?;
    Ok(connection)
}

#[tauri::command]
fn load_finances(app: AppHandle) -> Result<Option<SavedState>, String> {
    let connection = database(&app)?;
    let row = connection
        .query_row(
            "SELECT revision, data FROM finance_state WHERE id = 1",
            [],
            |row| Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    row.map(|(revision, data)| {
        serde_json::from_str(&data)
            .map(|data| SavedState { revision, data })
            .map_err(|_| "Data tersimpan tidak dapat dibaca.".to_string())
    })
    .transpose()
}

fn save_snapshot(connection: &Connection, revision: i64, data: &str) -> Result<i64, String> {
    let next = revision
        .checked_add(1)
        .filter(|next| *next > 0)
        .ok_or("Versi data tidak valid.")?;
    let changes = if revision == 0 {
        connection.execute(
            "INSERT INTO finance_state(id, revision, data) VALUES (1, 1, ?1) ON CONFLICT(id) DO NOTHING",
            [data],
        )
    } else {
        connection.execute(
            "UPDATE finance_state SET revision = ?1, data = ?2 WHERE id = 1 AND revision = ?3",
            params![next, data, revision],
        )
    }.map_err(|e| e.to_string())?;
    if changes == 0 {
        return Err("Data sudah berubah di jendela lain. Muat ulang sebelum menyimpan.".into());
    }
    Ok(next)
}

#[tauri::command]
fn save_finances(app: AppHandle, revision: i64, data: serde_json::Value) -> Result<i64, String> {
    let data = data.to_string();
    if data.len() > 5_000_000 {
        return Err("Data simpanan terlalu besar.".into());
    }
    save_snapshot(&database(&app)?, revision, &data)
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![load_finances, save_finances])
        .run(tauri::generate_context!())
        .expect("Gagal membuka FinTrack Windows");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stale_snapshots_cannot_overwrite_newer_changes() {
        let connection = Connection::open_in_memory().unwrap();
        connection.execute_batch(
            "CREATE TABLE finance_state(id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL);"
        ).unwrap();
        assert_eq!(save_snapshot(&connection, 0, "{}").unwrap(), 1);
        assert!(save_snapshot(&connection, 0, "[]").is_err());
        assert_eq!(
            save_snapshot(&connection, 1, "{\"saved\":true}").unwrap(),
            2
        );
        assert!(save_snapshot(&connection, 1, "[]").is_err());
        let value: String = connection
            .query_row("SELECT data FROM finance_state", [], |row| row.get(0))
            .unwrap();
        assert_eq!(value, "{\"saved\":true}");
    }
}
