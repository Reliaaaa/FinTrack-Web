#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

//! FinTrack Windows 1.0.0 public preview entry point.
//! It opens an isolated local demo database and does not contact the account service.

use fintrack::app_state::{apply_nav, apply_page};
use fintrack::controller;
use fintrack::{MainWindow, Theme};
use slint::ComponentHandle;

fn parse_args() -> Result<bool, String> {
    let mut dark = false;
    for arg in std::env::args().skip(1) {
        match arg.as_str() {
            "--dark" => dark = true,
            "-h" | "--help" => {
                println!("FinTrack Windows Preview 1.0.0\nOpsi: --dark\nData demo tersimpan di folder aplikasi FinTrack Codex.");
                std::process::exit(0);
            }
            "--db" | "--demo" | "--screenshot" => {
                return Err(format!(
                    "Opsi {arg} dinonaktifkan. FinTrack Codex memakai database demo terisolasi."
                ));
            }
            other => return Err(format!("Opsi tidak dikenal: {other}")),
        }
    }
    Ok(dark)
}

fn run() -> Result<(), String> {
    let dark = parse_args()?;
    // Preview is explicitly local demo mode. Do not resume cookies or contact the API.
    let store = fintrack::storage::Store::open_in_memory()?;
    let (data, revision) = store.load()?;
    let db_path = String::new();

    let ui = MainWindow::new().map_err(|e| format!("Gagal membuat jendela: {e}"))?;
    ui.global::<Theme>().set_dark(dark);
    ui.set_auth_view("signin".into());
    apply_nav(&ui);
    apply_page(&ui, "dashboard");
    let controller = controller::install(&ui, store, data, revision, db_path);
    controller.borrow_mut().init(&ui);
    controller.borrow_mut().set_demo()?;
    ui.run().map_err(|e| e.to_string())
}

fn main() {
    if let Err(error) = run() {
        eprintln!("Error: {error}");
        std::process::exit(1);
    }
}
