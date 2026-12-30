#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]

//! FinTrack Windows desktop entry point. Account sessions resume first; local demo opens only on request.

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
                println!("FinTrack Windows 1.0.1-rc.1\nOptions: --dark\nAccount sign-in opens first; local demo is available from the sign-in screen.");
                std::process::exit(0);
            }
            "--db" | "--demo" | "--screenshot" => {
                return Err(format!(
                    "Option {arg} is unavailable. Choose local demo from the sign-in screen."
                ));
            }
            other => return Err(format!("Opsi tidak dikenal: {other}")),
        }
    }
    Ok(dark)
}

fn run() -> Result<(), String> {
    let dark = parse_args()?;
    // Start with a blank in-memory shell. Private account data is only loaded after a
    // persisted session is validated; the local demo database opens only on user choice.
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
    controller.borrow_mut().resume_session(&ui);
    ui.run().map_err(|e| e.to_string())
}

fn main() {
    if let Err(error) = run() {
        eprintln!("Error: {error}");
        std::process::exit(1);
    }
}
