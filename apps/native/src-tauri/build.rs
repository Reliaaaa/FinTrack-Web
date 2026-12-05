fn main() {
    let commands = tauri_build::AppManifest::new().commands(&[
        "load_finances",
        "save_finances",
        "open_web_account",
        "load_live_gold",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands))
        .expect("Gagal menyiapkan izin FinTrack Windows");
}
