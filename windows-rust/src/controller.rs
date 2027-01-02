//! Pengendali aksi UI. Memegang data dan revisi, menyimpan lewat `Store`, lalu mengisi ulang
//! seluruh model halaman. Semua aksi masuk lewat `MainWindow::act(kunci, argumen)`.

use std::cell::RefCell;
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::rc::Rc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, Sender, TryRecvError};
use std::time::Duration;

use chrono::{Datelike, NaiveDate};
use slint::{ComponentHandle, ModelRc, SharedString, VecModel};

use crate::app_state::{
    apply_dashboard, apply_page, axis_max, build_dashboard, date_label, format_axis, hex_color,
    month_label, month_long,
};
use crate::finance::{self, BudgetStatus};
use crate::model::{
    parse_date, validate, Budget, Entry, EntryKind, FinanceData, Frequency, GoldMovement,
    GoldMovementKind, InvestmentAsset, ReceiptAttachment, Recurring, RecurringKind, Wallet,
    WalletKind, MAX_ATTACHMENT_BYTES,
};
use crate::storage::Store;
use crate::{CatCmp, MainWindow, RowData};

const EXPENSE_CATS: [&str; 8] = [
    "Makanan & Minuman",
    "Transportasi",
    "Tagihan & Utilitas",
    "Belanja",
    "Hiburan",
    "Kesehatan",
    "Pendidikan",
    "Lainnya",
];
const INCOME_CATS: [&str; 5] = ["Gaji", "Bonus", "Usaha", "Investasi", "Lainnya"];
const CAT_COLORS: [(&str, &str); 12] = [
    ("Makanan & Minuman", "#10b981"),
    ("Transportasi", "#3b82f6"),
    ("Tagihan & Utilitas", "#f59e0b"),
    ("Belanja", "#f43f5e"),
    ("Hiburan", "#8b5cf6"),
    ("Kesehatan", "#14b8a6"),
    ("Pendidikan", "#6366f1"),
    ("Gaji", "#10b981"),
    ("Bonus", "#22c55e"),
    ("Usaha", "#0ea5e9"),
    ("Investasi", "#8b5cf6"),
    ("Lainnya", "#94a3b8"),
];
const PAGE_SIZE: usize = 10;
/// Penanda galat konflik revisi (data sudah dimuat ulang, form ditutup).
const CONFLICT: &str = "__konflik_revisi__";

fn sync_error_message(error: &str) -> (&str, Option<Duration>) {
    if let Some(rest) = error.strip_prefix("__retry_after=") {
        if let Some((seconds, message)) = rest.split_once("__ ") {
            if let Ok(seconds) = seconds.parse::<u64>() {
                return (message, Some(Duration::from_secs(seconds.clamp(1, 3600))));
            }
        }
    }
    (error, None)
}

enum AuthJob {
    Resume,
    Login {
        email: String,
        password: String,
    },
    GoogleSignIn,
    GoogleLink {
        account_id: String,
    },
    Register {
        name: String,
        email: String,
        password: String,
    },
    Forgot {
        email: String,
    },
    Verify {
        email: String,
        otp: String,
    },
    Reset {
        email: String,
        token: String,
        password: String,
    },
    Logout,
    Sync {
        account_id: String,
        version: String,
        local: FinanceData,
        local_revision: u64,
    },
    SyncRemote,
    CheckUpdate,
    GoldSpot,
    LoadAccountSettings {
        account_id: String,
    },
    SetAccountPhoto {
        account_id: String,
        image: Option<String>,
    },
    ChangePassword {
        account_id: String,
        current: String,
        new: String,
    },
}

enum AuthReplyKind {
    Login(crate::auth::AuthSession, crate::auth::SyncSnapshot),
    NotResumed,
    Registered,
    ResetRequested,
    ResetToken(String),
    PasswordReset,
    LoggedOut,
    GoogleLinked,
    Synced(crate::auth::SyncSnapshot, u64),
    CloudReady(crate::auth::SyncSnapshot),
    UpdateChecked(String),
    GoldSpot(crate::auth::GoldSpotQuote),
    GoldSpotError(String),
    AccountSettings(crate::auth::AccountSettings),
    AccountPhotoUpdated,
    PasswordChanged,
}

struct AuthReply {
    client: Option<crate::auth::AuthClient>,
    result: Result<AuthReplyKind, String>,
    account_job: bool,
}

static COUNTER: AtomicU64 = AtomicU64::new(1);

fn require_json_path(path: &std::path::Path) -> Result<(), String> {
    if path
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
    {
        Ok(())
    } else {
        Err("File cadangan harus menggunakan ekstensi .json.".into())
    }
}

fn picked_path_arg(value: &str) -> Option<(String, PathBuf)> {
    let (original, path): (String, String) = serde_json::from_str(value).ok()?;
    Some((original, PathBuf::from(path)))
}

fn hex_bytes(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0x0f) as usize] as char);
    }
    out
}

fn receipt_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        Some("image/jpeg")
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

fn decode_hex_bytes(value: &str) -> Result<Vec<u8>, String> {
    let (pairs, remainder) = value.as_bytes().as_chunks::<2>();
    if !remainder.is_empty() {
        return Err("Data lampiran rusak.".into());
    }
    pairs
        .iter()
        .map(|pair| {
            let hi = (pair[0] as char)
                .to_digit(16)
                .ok_or("Data lampiran rusak.")? as u8;
            let lo = (pair[1] as char)
                .to_digit(16)
                .ok_or("Data lampiran rusak.")? as u8;
            Ok((hi << 4) | lo)
        })
        .collect()
}

fn parse_grams_micros(raw: &str) -> Result<i64, String> {
    parse_grams_micros_with_zero(raw, false)
}

fn parse_grams_micros_with_zero(raw: &str, allow_zero: bool) -> Result<i64, String> {
    let normalized = raw.trim().replace(',', ".");
    let (whole, fraction) = normalized.split_once('.').unwrap_or((&normalized, ""));
    if whole.is_empty()
        || !whole.bytes().all(|b| b.is_ascii_digit())
        || fraction.len() > 6
        || !fraction.bytes().all(|b| b.is_ascii_digit())
    {
        return Err("Berat emas harus berupa angka hingga enam angka desimal.".into());
    }
    let whole: i64 = whole.parse().map_err(|_| "Berat emas di luar batas.")?;
    let mut frac = fraction.to_string();
    while frac.len() < 6 {
        frac.push('0');
    }
    let frac: i64 = if frac.is_empty() {
        0
    } else {
        frac.parse().unwrap_or(0)
    };
    let result = whole
        .checked_mul(1_000_000)
        .and_then(|v| v.checked_add(frac))
        .ok_or("Berat emas di luar batas.")?;
    if !(0..=1_000_000_000_000_000).contains(&result) || (result == 0 && !allow_zero) {
        return Err(if allow_zero {
            "Berat emas tidak boleh melebihi 1 miliar gram."
        } else {
            "Berat emas harus lebih dari nol dan tidak lebih dari 1 miliar gram."
        }
        .into());
    }
    Ok(result)
}

fn format_grams_micros(value: i64) -> String {
    let whole = value / 1_000_000;
    let fraction = value % 1_000_000;
    if fraction == 0 {
        whole.to_string()
    } else {
        format!("{whole},{fraction:06}")
            .trim_end_matches('0')
            .to_string()
    }
}

/// Aksi yang menunggu konfirmasi pengguna.
#[derive(Clone)]
enum Pending {
    Entry(String),
    Wallet(String),
    Budget(String),
    Recurring(String),
    Restore(Box<FinanceData>, PathBuf),
    CloudRestore(Box<FinanceData>, String),
}

pub struct Controller {
    store: Store,
    ui: slint::Weak<MainWindow>,
    data: FinanceData,
    rev: u64,
    today: NaiveDate,
    pending: Option<Pending>,
    remove_receipt: bool,
    /// Id entri/anggaran/jadwal/dompet yang sedang diubah ("" = baru).
    editing: String,
    /// Id dompet untuk pilihan dropdown formulir (urutan sama dengan `f-wallet-opts`).
    form_wallets: Vec<String>,
    gold_movement_wallets: Vec<String>,
    gold_movement_wallet_id: String,
    /// Daftar kategori yang tampil di formulir (urutan sama dengan `f-category-opts`).
    form_categories: Vec<String>,
    tx_page: usize,
    rec_page: usize,
    db_path: String,
    auth_tx: Sender<AuthReply>,
    auth_rx: Receiver<AuthReply>,
    auth_busy: bool,
    auth_client: Option<crate::auth::AuthClient>,
    sync_version: String,
    sync_dirty: bool,
    sync_in_flight: bool,
    sync_retry_after: Option<std::time::Instant>,
    sync_conflict_account_id: String,
    poll_timer: slint::Timer,
    reset_token: String,
    account_id: String,
    auth_origin: String,
    account_root: Option<PathBuf>,
    demo_db_path: Option<PathBuf>,
}

fn new_id(prefix: &str) -> String {
    let n = COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}-{}-{n}", chrono::Local::now().timestamp_millis())
}

fn model<T: Clone + 'static>(items: Vec<T>) -> ModelRc<T> {
    ModelRc::new(VecModel::from(items))
}

fn strs(items: &[String]) -> ModelRc<SharedString> {
    model(items.iter().map(SharedString::from).collect())
}

fn clear_account_scoped_ui(ui: &MainWindow) {
    ui.set_auth_email("".into());
    ui.set_auth_name("".into());
    ui.set_auth_password("".into());
    ui.set_auth_code("".into());
    ui.set_account_password_current("".into());
    ui.set_account_password_new("".into());
    ui.set_account_google_email("".into());
    ui.set_tx_search("".into());
    ui.set_tx_wallet_idx(0);
    ui.set_tx_type_idx(0);
    ui.set_tx_cat_idx(0);
    ui.set_tx_from("".into());
    ui.set_tx_to("".into());
    ui.set_tx_wallet_opts(strs(&[]));
    ui.set_tx_category_opts(strs(&[]));
    ui.set_f_id("".into());
    ui.set_f_kind(0);
    ui.set_f_title("".into());
    ui.set_f_amount("".into());
    ui.set_f_date("".into());
    ui.set_f_note("".into());
    ui.set_f_receipt_path("".into());
    ui.set_f_has_receipt(false);
    ui.set_f_wallet(0);
    ui.set_f_target(0);
    ui.set_f_category(0);
    ui.set_f_wkind(0);
    ui.set_f_color("".into());
    ui.set_f_wallet_opts(strs(&[]));
    ui.set_f_category_opts(strs(&[]));
    ui.set_f_name("".into());
    ui.set_f_opening("".into());
    ui.set_f_goal("".into());
    ui.set_f_budget_title("".into());
    ui.set_f_budget_limit("".into());
    ui.set_f_budget_start("".into());
    ui.set_f_budget_end("".into());
    ui.set_f_budget_repeat(false);
    ui.set_f_budget_cat(0);
    ui.set_f_budget_period(0);
    ui.set_f_gold_name("".into());
    ui.set_f_gold_grams("".into());
    ui.set_f_gold_cost("".into());
    ui.set_f_gold_quote("".into());
    ui.set_f_gold_target("".into());
    ui.set_f_gold_movement_kind(0);
    ui.set_f_gold_movement_date("".into());
    ui.set_f_gold_movement_wallet_idx(0);
    ui.set_f_gold_movement_grams("".into());
    ui.set_f_gold_movement_wallet_id("".into());
    ui.set_f_gold_movement_wallet_opts(strs(&[]));
    ui.set_f_rec_title("".into());
    ui.set_f_rec_amount("".into());
    ui.set_f_rec_next("".into());
    ui.set_f_rec_kind(0);
    ui.set_f_rec_wallet(0);
    ui.set_f_rec_cat(0);
    ui.set_f_rec_freq(1);
    ui.set_form_title("".into());
    ui.set_form_error("".into());
    ui.set_form_kind("".into());
}

fn cat_color(name: &str) -> slint::Color {
    let hex = CAT_COLORS
        .iter()
        .find(|(n, _)| *n == name)
        .map(|(_, h)| *h)
        .unwrap_or("#94a3b8");
    hex_color(hex)
}

fn wkind_index(k: WalletKind) -> i32 {
    match k {
        WalletKind::Bank => 0,
        WalletKind::Ewallet => 1,
        WalletKind::Cash => 2,
        WalletKind::Credit => 3,
        WalletKind::Investment => 4,
    }
}

fn wkind_from(i: i32) -> WalletKind {
    match i {
        1 => WalletKind::Ewallet,
        2 => WalletKind::Cash,
        3 => WalletKind::Credit,
        4 => WalletKind::Investment,
        _ => WalletKind::Bank,
    }
}

fn wkind_label(k: WalletKind) -> &'static str {
    match k {
        WalletKind::Bank => "REKENING BANK",
        WalletKind::Ewallet => "E-WALLET",
        WalletKind::Cash => "TUNAI",
        WalletKind::Credit => "KARTU KREDIT",
        WalletKind::Investment => "SIMPANAN",
    }
}

fn kind_label(k: EntryKind) -> &'static str {
    match k {
        EntryKind::Income => "Pemasukan",
        EntryKind::Expense => "Pengeluaran",
        EntryKind::Transfer => "Transfer",
    }
}

fn kind_tone(k: EntryKind) -> &'static str {
    match k {
        EntryKind::Income => "income",
        EntryKind::Expense => "expense",
        EntryKind::Transfer => "transfer",
    }
}

/// Angka dari teks bebas ("125.000", "Rp 1.250.000" → 125000 / 1250000). Kosong = 0.
fn parse_amount(s: &str) -> Result<i64, String> {
    let digits: String = s.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.is_empty() {
        return Ok(0);
    }
    digits
        .parse::<i64>()
        .map_err(|_| "Nominal terlalu besar.".to_string())
}

/// Format input nominal dengan titik ribuan ("125000" → "125.000").
fn group_digits(v: i64) -> String {
    finance::format_rupiah(v)
        .trim_start_matches("Rp ")
        .to_string()
}

fn shift_months(d: NaiveDate, n: i32) -> NaiveDate {
    let total = d.year() * 12 + d.month0() as i32 + n;
    let (y, m) = (total.div_euclid(12), total.rem_euclid(12) as u32 + 1);
    NaiveDate::from_ymd_opt(y, m, 1).unwrap_or(d)
}

fn month_key(d: NaiveDate) -> String {
    d.format("%Y-%m").to_string()
}

fn signed(kind: EntryKind, amount: i64) -> String {
    match kind {
        EntryKind::Income => format!("+{}", finance::format_rupiah(amount)),
        EntryKind::Expense => format!("-{}", finance::format_rupiah(amount)),
        EntryKind::Transfer => finance::format_rupiah(amount),
    }
}

fn row(id: &str) -> RowData {
    RowData {
        id: id.into(),
        title: SharedString::default(),
        sub: SharedString::default(),
        date: SharedString::default(),
        category: SharedString::default(),
        wallet: SharedString::default(),
        amount: SharedString::default(),
        tone: "muted".into(),
        swatch: slint::Color::from_rgb_u8(0x94, 0xa3, 0xb8),
        ratio: 0.0,
        status: SharedString::default(),
        status_tone: "muted".into(),
        active: true,
        has_goal: false,
        has_receipt: false,
    }
}

/// Memasang pengendali ke jendela. Mengembalikan handle yang dipakai untuk pemuatan awal.
pub fn install(
    ui: &MainWindow,
    store: Store,
    data: FinanceData,
    rev: u64,
    db_path: String,
) -> Rc<RefCell<Controller>> {
    let (auth_tx, auth_rx) = mpsc::channel();
    let ctrl = Rc::new(RefCell::new(Controller {
        store,
        ui: ui.as_weak(),
        data,
        rev,
        today: chrono::Local::now().date_naive(),
        pending: None,
        remove_receipt: false,
        editing: String::new(),
        form_wallets: Vec::new(),
        gold_movement_wallets: Vec::new(),
        gold_movement_wallet_id: String::new(),
        form_categories: Vec::new(),
        tx_page: 0,
        rec_page: 0,
        db_path,
        auth_tx,
        auth_rx,
        auth_busy: false,
        auth_client: None,
        sync_version: String::new(),
        sync_dirty: false,
        sync_in_flight: false,
        sync_retry_after: None,
        sync_conflict_account_id: String::new(),
        poll_timer: slint::Timer::default(),
        reset_token: String::new(),
        account_id: String::new(),
        auth_origin: crate::auth::DEFAULT_API_ORIGIN.into(),
        account_root: None,
        demo_db_path: None,
    }));
    let c = ctrl.clone();
    let ui_weak = ui.as_weak();
    ui.on_act(move |k, a| {
        let key = k.as_str();
        let arg = a.as_str();
        let picker_kind = match key {
            "entry-receipt-pick" => Some((true, "png")),
            "account-photo-pick" => Some((true, "photo")),
            "set-backup-pick" => Some((false, "json")),
            "set-restore-pick" => Some((true, "json")),
            "tx-csv" | "rep-csv" | "set-export-all" => Some((false, "csv")),
            "rep-xlsx" => Some((false, "xlsx")),
            "rep-pdf" | "print" => Some((false, "pdf")),
            "rec-ics" => Some((false, "ics")),
            "entry-receipt-export" => Some((false, "receipt")),
            _ => None,
        };
        if let Some((open, requested_extension)) = picker_kind {
            if let Some(window) = ui_weak.upgrade() {
                window.set_notice("".into());
            }
            let extension = if requested_extension == "receipt" {
                c.try_borrow()
                    .ok()
                    .and_then(|controller| {
                        controller
                            .data
                            .entries
                            .iter()
                            .find(|entry| entry.id == arg)
                            .and_then(|entry| entry.receipt.as_ref())
                            .map(|receipt| {
                                match receipt.mime.as_str() {
                                    "image/jpeg" => "jpg",
                                    "image/webp" => "webp",
                                    _ => "png",
                                }
                                .to_string()
                            })
                    })
                    .unwrap_or_else(|| "png".into())
            } else {
                requested_extension.into()
            };
            let choice = if open {
                let extensions: &[&str] =
                    if key == "entry-receipt-pick" || key == "account-photo-pick" {
                        &["png", "jpg", "jpeg", "webp"]
                    } else {
                        &["json"]
                    };
                crate::picker::open_file(extensions)
            } else {
                let suggested = match key {
                    "set-backup-pick" => "fintrack-backup",
                    "entry-receipt-export" => "fintrack-struk",
                    _ => "fintrack-export",
                };
                crate::picker::save_file(suggested, &extension)
            };
            match choice {
                Ok(Some(path)) if key == "account-photo-pick" => {
                    match crate::account_settings::read_profile_photo(&path) {
                        Ok(image) => {
                            if let (Some(window), Ok(mut controller)) =
                                (ui_weak.upgrade(), c.try_borrow_mut())
                            {
                                let account_id = controller.account_id.clone();
                                controller.start_auth_job(
                                    &window,
                                    AuthJob::SetAccountPhoto {
                                        account_id,
                                        image: Some(image),
                                    },
                                );
                            }
                        }
                        Err(error) => {
                            if let Some(window) = ui_weak.upgrade() {
                                window.set_account_settings_error(error.into());
                            }
                        }
                    }
                    return;
                }
                Ok(Some(path)) if key == "entry-receipt-pick" => {
                    if let Some(window) = ui_weak.upgrade() {
                        window.set_f_receipt_path(path.display().to_string().into());
                        window.set_notice(
                            "Struk dipilih. Simpan transaksi untuk melampirkannya.".into(),
                        );
                    }
                    return;
                }
                Ok(Some(path)) => {
                    let (action, action_arg) = match key {
                        "set-backup-pick" => ("set-backup", path.display().to_string()),
                        "set-restore-pick" => ("set-restore", path.display().to_string()),
                        _ => (
                            key,
                            serde_json::to_string(&(arg, path.display().to_string()))
                                .unwrap_or_default(),
                        ),
                    };
                    if let Ok(mut controller) = c.try_borrow_mut() {
                        controller.handle(action, &action_arg);
                    }
                    return;
                }
                Ok(None) => {
                    if let Some(window) = ui_weak.upgrade() {
                        window.set_notice("".into());
                    }
                    return;
                }
                Err(error) => {
                    if cfg!(target_os = "linux")
                        && !open
                        && key != "set-backup-pick"
                        && error.contains("Dialog simpan tidak tersedia")
                    {
                        let base = dirs::download_dir()
                            .or_else(dirs::document_dir)
                            .or_else(dirs::home_dir)
                            .unwrap_or_else(|| PathBuf::from("."));
                        let _ = std::fs::create_dir_all(&base);
                        let fallback = base.join(format!(
                            "fintrack-export-{}.{}",
                            chrono::Local::now().format("%Y%m%d-%H%M%S-%f"),
                            extension
                        ));
                        let action_arg =
                            serde_json::to_string(&(arg, fallback.display().to_string()))
                                .unwrap_or_default();
                        if let Ok(mut controller) = c.try_borrow_mut() {
                            controller.handle(key, &action_arg);
                        }
                    } else if let Some(window) = ui_weak.upgrade() {
                        window.set_notice(error.into());
                    }
                    return;
                }
            }
        }
        if let Ok(mut c) = c.try_borrow_mut() {
            c.handle(key, arg);
        }
    });
    let password_ctrl = ctrl.clone();
    let password_ui = ui.as_weak();
    ui.on_account_password_change(move |current, new| {
        if let (Some(window), Ok(mut controller)) =
            (password_ui.upgrade(), password_ctrl.try_borrow_mut())
        {
            if current.len() > 128 || new.len() > 128 {
                window.set_account_settings_error(
                    "Kata sandi harus berisi 8 sampai 72 byte UTF-8.".into(),
                );
                window.set_account_password_current("".into());
                window.set_account_password_new("".into());
                return;
            }
            let account_id = controller.account_id.clone();
            controller.start_auth_job(
                &window,
                AuthJob::ChangePassword {
                    account_id,
                    current: current.to_string(),
                    new: new.to_string(),
                },
            );
        }
    });
    let poll = ctrl.clone();
    let poll_weak = Rc::downgrade(&poll);
    ctrl.borrow().poll_timer.start(
        slint::TimerMode::Repeated,
        Duration::from_millis(120),
        move || {
            if let Some(poll) = poll_weak.upgrade() {
                if let Ok(mut controller) = poll.try_borrow_mut() {
                    controller.poll_auth_replies();
                }
            }
        },
    );
    ctrl
}

impl Controller {
    /// Inject an isolated API and data root for deterministic local integration tests.
    pub fn configure_runtime(
        &mut self,
        origin: String,
        account_root: PathBuf,
        demo_db_path: PathBuf,
    ) {
        self.auth_origin = origin;
        self.account_root = Some(account_root);
        self.demo_db_path = Some(demo_db_path);
        self.auth_client = None;
    }

    /// Resume a persisted account session without blocking Slint's event loop.
    pub fn resume_session(&mut self, ui: &MainWindow) {
        ui.set_auth_view("signin".into());
        self.start_auth_job(ui, AuthJob::Resume);
    }

    fn start_auth_job(&mut self, ui: &MainWindow, job: AuthJob) {
        if self.auth_busy {
            return;
        }
        let account_job = matches!(
            &job,
            AuthJob::LoadAccountSettings { .. }
                | AuthJob::SetAccountPhoto { .. }
                | AuthJob::ChangePassword { .. }
        );
        self.auth_busy = true;
        ui.set_auth_busy(true);
        ui.set_auth_status_error(false);
        ui.set_account_busy(true);
        if account_job {
            ui.set_account_settings_error("".into());
            ui.set_account_settings_status("Memproses pengaturan akun…".into());
        } else {
            ui.set_auth_status("Menghubungi layanan akun…".into());
        }
        ui.set_auth_error("".into());
        let sender = self.auth_tx.clone();
        let mut worker_client = self.auth_client.take();
        let auth_origin = self.auth_origin.clone();
        std::thread::spawn(move || {
            let result = (|| -> Result<AuthReplyKind, String> {
                if worker_client.is_none() {
                    worker_client = Some(crate::auth::AuthClient::new(auth_origin)?);
                }
                let client = worker_client.as_mut().expect("client initialized above");
                match job {
                    AuthJob::Resume => match client.resume()? {
                        Some(session) => {
                            let snapshot = client.fetch_data()?;
                            Ok(AuthReplyKind::Login(session, snapshot))
                        }
                        None => Ok(AuthReplyKind::NotResumed),
                    },
                    AuthJob::Login { email, password } => {
                        let session = client.login(&email, &password)?;
                        let snapshot = client.fetch_data()?;
                        Ok(AuthReplyKind::Login(session, snapshot))
                    }
                    AuthJob::GoogleSignIn => {
                        let session = client.google_sign_in()?;
                        let snapshot = client.fetch_data()?;
                        Ok(AuthReplyKind::Login(session, snapshot))
                    }
                    AuthJob::GoogleLink { account_id } => {
                        client.google_link(&account_id)?;
                        Ok(AuthReplyKind::GoogleLinked)
                    }
                    AuthJob::Register {
                        name,
                        email,
                        password,
                    } => {
                        client.register(&name, &email, &password)?;
                        Ok(AuthReplyKind::Registered)
                    }
                    AuthJob::Forgot { email } => {
                        client.request_password_reset(&email)?;
                        Ok(AuthReplyKind::ResetRequested)
                    }
                    AuthJob::Verify { email, otp } => Ok(AuthReplyKind::ResetToken(
                        client.verify_password_reset(&email, &otp)?,
                    )),
                    AuthJob::Reset {
                        email,
                        token,
                        password,
                    } => {
                        client.reset_password(&email, &token, &password)?;
                        Ok(AuthReplyKind::PasswordReset)
                    }
                    AuthJob::Logout => {
                        client.logout()?;
                        Ok(AuthReplyKind::LoggedOut)
                    }
                    AuthJob::Sync {
                        account_id,
                        version,
                        local,
                        local_revision,
                    } => {
                        if version.is_empty() {
                            return Err("Sinkronisasi belum memiliki versi dasar cloud. Ambil data cloud terlebih dahulu.".into());
                        }
                        let next_version = client.put_data(&account_id, &version, &local)?;
                        Ok(AuthReplyKind::Synced(
                            crate::auth::SyncSnapshot {
                                data: local,
                                version: next_version,
                            },
                            local_revision,
                        ))
                    }
                    AuthJob::SyncRemote => Ok(AuthReplyKind::CloudReady(client.fetch_data()?)),
                    AuthJob::CheckUpdate => Ok(AuthReplyKind::UpdateChecked(
                        crate::auth::AuthClient::latest_stable_release()?,
                    )),
                    AuthJob::GoldSpot => Ok(match client.gold_spot_quote() {
                        Ok(quote) => AuthReplyKind::GoldSpot(quote),
                        Err(error) => AuthReplyKind::GoldSpotError(error),
                    }),
                    AuthJob::LoadAccountSettings { account_id } => Ok(
                        AuthReplyKind::AccountSettings(client.account_settings(&account_id)?),
                    ),
                    AuthJob::SetAccountPhoto { account_id, image } => {
                        client.update_profile_photo(&account_id, image.as_deref())?;
                        Ok(AuthReplyKind::AccountPhotoUpdated)
                    }
                    AuthJob::ChangePassword {
                        account_id,
                        current,
                        new,
                    } => {
                        crate::account_settings::validate_password_change(&current, &new)?;
                        client.change_password(&account_id, &current, &new)?;
                        Ok(AuthReplyKind::PasswordChanged)
                    }
                }
            })();
            let _ = sender.send(AuthReply {
                client: worker_client,
                result,
                account_job,
            });
        });
    }

    pub fn poll_auth_replies(&mut self) {
        loop {
            let reply = match self.auth_rx.try_recv() {
                Ok(reply) => reply,
                Err(TryRecvError::Empty | TryRecvError::Disconnected) => break,
            };
            self.auth_busy = false;
            self.auth_client = reply.client;
            let failed_sync = self.sync_in_flight;
            self.sync_in_flight = false;
            let Some(ui) = self.ui.upgrade() else {
                continue;
            };
            ui.set_account_busy(false);
            ui.set_auth_busy(false);
            match reply.result {
                Ok(AuthReplyKind::Login(session, snapshot)) => {
                    let display_name = if !session.name.is_empty() {
                        session.name.clone()
                    } else if !session.email.is_empty() {
                        session.email.clone()
                    } else {
                        format!("Akun {}", session.user_id)
                    };
                    if let Err(error) = self.set_authenticated_session(session, snapshot) {
                        ui.set_auth_error(error.into());
                        ui.set_auth_view("signin".into());
                    } else {
                        if ui.get_auth_user().is_empty() {
                            ui.set_auth_user(display_name.into());
                        }
                    }
                    ui.set_auth_password("".into());
                }
                Ok(AuthReplyKind::NotResumed) => {
                    ui.set_auth_view("signin".into());
                    ui.set_auth_status("".into());
                    ui.set_auth_user("".into());
                }
                Ok(AuthReplyKind::Registered) => {
                    ui.set_auth_view("signin".into());
                    ui.set_auth_password("".into());
                    ui.set_auth_status("Akun dibuat. Silakan masuk untuk melanjutkan.".into());
                }
                Ok(AuthReplyKind::ResetRequested) => {
                    ui.set_auth_view("verify".into());
                    ui.set_auth_password("".into());
                    ui.set_auth_code("".into());
                    ui.set_auth_status(
                        "Jika alamat terdaftar, kode verifikasi sudah dikirim.".into(),
                    );
                }
                Ok(AuthReplyKind::ResetToken(token)) => {
                    self.reset_token = token;
                    ui.set_auth_view("reset".into());
                    ui.set_auth_code("".into());
                    ui.set_auth_status("Kode terverifikasi. Buat kata sandi baru.".into());
                }
                Ok(AuthReplyKind::PasswordReset) => {
                    self.reset_token.clear();
                    ui.set_auth_view("signin".into());
                    ui.set_auth_password("".into());
                    ui.set_auth_status("Kata sandi diperbarui. Silakan masuk.".into());
                }
                Ok(AuthReplyKind::LoggedOut) => {
                    self.set_signed_out();
                }
                Ok(AuthReplyKind::GoogleLinked) => {
                    ui.set_auth_status("Akun Google tertaut.".into());
                    self.start_auth_job(
                        &ui,
                        AuthJob::LoadAccountSettings {
                            account_id: self.account_id.clone(),
                        },
                    );
                }
                Ok(AuthReplyKind::Synced(snapshot, synced_revision)) => {
                    self.sync_version = snapshot.version.clone();
                    if let Err(error) = self.store.set_sync_base(&snapshot.version, synced_revision)
                    {
                        ui.set_auth_status(format!("Sinkronisasi selesai, tetapi versi dasar lokal gagal disimpan: {error}").into());
                        continue;
                    }
                    ui.set_auth_status(if self.rev == synced_revision {
                        "Sinkronisasi selesai.".into()
                    } else {
                        "Versi ini tersinkron; perubahan yang dibuat selama proses masih menunggu sinkronisasi.".into()
                    });
                    if self.rev != synced_revision {
                        self.sync_dirty = true;
                    }
                }
                Ok(AuthReplyKind::CloudReady(snapshot)) => {
                    self.pending = Some(Pending::CloudRestore(
                        Box::new(snapshot.data),
                        snapshot.version,
                    ));
                    ui.set_form_title("Gunakan data cloud".into());
                    ui.set_f_confirm_msg("Data perangkat akan dicadangkan sebagai JSON lalu diganti dengan versi cloud. Lanjutkan?".into());
                    ui.set_f_confirm_label("Cadangkan & ganti".into());
                    ui.set_form_kind("confirm".into());
                    ui.set_auth_busy(false);
                }
                Ok(AuthReplyKind::UpdateChecked(version)) => {
                    let current = env!("CARGO_PKG_VERSION");
                    let status = if crate::auth::stable_release_is_newer(current, &version) {
                        format!("Versi stabil terbaru: {version}. Unduh hanya dari halaman rilis resmi.")
                    } else if current.contains('-') {
                        format!("Versi stabil terbaru: {version}. Kandidat ini tidak akan diturunkan otomatis.")
                    } else {
                        format!("Anda menggunakan versi stabil terbaru ({current}).")
                    };
                    ui.set_auth_status(status.into());
                }
                Ok(AuthReplyKind::GoldSpot(quote)) => {
                    ui.set_inv_spot_busy(false);
                    ui.set_inv_spot_error(false);
                    let mut next = self.data.clone();
                    let mut filled = 0usize;
                    for wallet in &mut next.wallets {
                        if wallet.investment_asset == Some(InvestmentAsset::Gold)
                            && wallet.gold_quote_per_gram.is_none()
                        {
                            wallet.gold_quote_per_gram = Some(quote.price_per_gram_idr);
                            filled += 1;
                        }
                    }
                    if filled > 0 {
                        if let Err(error) = self.commit(next) {
                            ui.set_inv_spot_status(
                                format!("Quote didapat, tetapi penyimpanan gagal: {error}").into(),
                            );
                            continue;
                        }
                    }
                    let freshness = if quote.is_stale {
                        quote.delayed_minutes.map_or_else(
                            || "Harga spot tertunda".to_string(),
                            |minutes| format!("Harga spot tertunda {minutes} menit"),
                        )
                    } else {
                        "Harga spot terbaru".to_string()
                    };
                    ui.set_inv_spot_status(format!("{freshness}: {}/gram. Quote manual tetap dipertahankan; {filled} quote kosong diisi.", finance::format_rupiah(quote.price_per_gram_idr)).into());
                    self.refresh(&ui);
                }
                Ok(AuthReplyKind::GoldSpotError(error)) => {
                    ui.set_inv_spot_busy(false);
                    ui.set_inv_spot_error(true);
                    ui.set_inv_spot_status(error.into());
                }
                Ok(AuthReplyKind::AccountSettings(settings)) => {
                    ui.set_account_photo_data(settings.profile_photo.unwrap_or_default().into());
                    ui.set_account_has_password(settings.has_password);
                    ui.set_account_google_email(settings.google_email.unwrap_or_default().into());
                    ui.set_account_settings_status("Pengaturan akun dimuat.".into());
                }
                Ok(AuthReplyKind::AccountPhotoUpdated) => {
                    ui.set_account_settings_status("Foto profil diperbarui.".into());
                    self.start_auth_job(
                        &ui,
                        AuthJob::LoadAccountSettings {
                            account_id: self.account_id.clone(),
                        },
                    );
                }
                Ok(AuthReplyKind::PasswordChanged) => {
                    ui.set_account_settings_status("Kata sandi diperbarui.".into());
                    ui.set_account_password_current("".into());
                    ui.set_account_password_new("".into());
                }
                Err(error) => {
                    let (visible_error, retry_delay) = sync_error_message(&error);
                    if failed_sync && retry_delay.is_some() {
                        self.sync_dirty = true;
                        self.sync_retry_after =
                            retry_delay.map(|delay| std::time::Instant::now() + delay);
                    }
                    if reply.account_job {
                        ui.set_account_settings_error(error.into());
                        ui.set_account_password_current("".into());
                        ui.set_account_password_new("".into());
                    } else if visible_error.starts_with("Konflik sinkronisasi") {
                        self.sync_conflict_account_id = self.account_id.clone();
                        ui.set_auth_status(visible_error.into());
                    } else {
                        ui.set_auth_error(visible_error.into());
                        ui.set_auth_status("".into());
                    }
                    ui.set_auth_password("".into());
                    ui.set_auth_code("".into());
                }
            }
            self.start_queued_sync();
        }
        self.start_queued_sync();
    }

    fn replace_local_data(&mut self, data: FinanceData) -> Result<(), String> {
        validate(&data)?;
        let revision = self.store.save(&data, self.rev)?;
        self.data = data;
        self.rev = revision;
        Ok(())
    }

    /// Switch to an account's isolated v4 database before showing private financial data.
    pub fn set_authenticated_session(
        &mut self,
        session: crate::auth::AuthSession,
        snapshot: crate::auth::SyncSnapshot,
    ) -> Result<(), String> {
        self.sync_dirty = false;
        self.sync_retry_after = None;
        self.sync_in_flight = false;
        let path = if let Some(root) = &self.account_root {
            crate::storage::account_db_path_under(root, &session.user_id)?
        } else {
            crate::storage::account_db_path(&session.user_id)?
        };
        let created = !path.exists();
        let mut store = Store::open(&path)?;
        let (mut data, mut rev) = store.load()?;
        let base = store.sync_base()?;
        // A database file can survive a crash between `Store::open` (which creates the
        // default revision-1 row) and the first successful cloud import/base marker.
        // Treat only that untouched seed as clean so login retries the import; a locally
        // edited database without a base remains dirty and is never overwritten.
        let uninitialized_seed =
            base.is_none() && rev == 1 && data == crate::storage::initial_data();
        let clean = created
            || uninitialized_seed
            || base
                .as_ref()
                .is_some_and(|(_, base_revision)| rev <= *base_revision);
        let mut sync_version = base.map(|(version, _)| version).unwrap_or_default();
        let status = if clean {
            let mut incoming = snapshot.data;
            incoming = crate::web_data::merge_local_metadata(incoming, &data);
            validate(&incoming)?;
            rev = store.save(&incoming, rev)?;
            sync_version = snapshot.version.clone();
            store.set_sync_base(&sync_version, rev)?;
            data = incoming;
            "Akun tersambung dan data cloud dimuat."
        } else {
            "Akun tersambung. Data perangkat belum tersinkron; data cloud tidak mengganti perubahan lokal."
        };
        if created && !clean {
            return Err("Tidak dapat menyiapkan data akun baru.".into());
        }
        self.store = store;
        self.data = data;
        self.rev = rev;
        self.db_path = path.display().to_string();
        self.account_id = session.user_id;
        self.sync_version = sync_version;
        self.sync_dirty = !clean && !self.sync_version.is_empty();
        self.pending = None;
        self.editing.clear();
        self.remove_receipt = false;
        self.form_wallets.clear();
        self.form_categories.clear();
        self.tx_page = 0;
        self.rec_page = 0;
        if let Some(ui) = self.ui.upgrade() {
            ui.set_auth_user(if session.name.is_empty() {
                session.email.clone().into()
            } else {
                session.name.clone().into()
            });
            ui.set_is_demo(false);
            ui.set_auth_view("main".into());
            ui.set_auth_error("".into());
            ui.set_auth_status(status.into());
            ui.set_auth_password("".into());
            ui.set_auth_code("".into());
            ui.set_notice("".into());
            ui.set_set_backup("".into());
            ui.set_set_restore("".into());
            clear_account_scoped_ui(&ui);
            self.dispatch(&ui, "rep-range", "")?;
            // Clear/rebind account-owned transaction rows even while dashboard is active.
            // Otherwise the hidden model can retain rows from the previous account.
            self.refresh_account_models(&ui);
            apply_page(&ui, "dashboard");
            self.refresh(&ui);
            self.start_auth_job(
                &ui,
                AuthJob::LoadAccountSettings {
                    account_id: self.account_id.clone(),
                },
            );
        }
        Ok(())
    }

    /// Enter the explicitly requested local demo store, seeding sample content only once.
    pub fn set_demo(&mut self) -> Result<(), String> {
        let path = if let Some(path) = &self.demo_db_path {
            path.clone()
        } else {
            crate::storage::default_db_path()?
        };
        let created = !path.exists();
        let mut store = Store::open(&path)?;
        let (mut data, mut rev) = store.load()?;
        if created {
            data = crate::demo::sample_data(chrono::Local::now().date_naive());
            rev = store.save(&data, rev)?;
        }
        self.store = store;
        self.data = data;
        self.rev = rev;
        self.db_path = path.display().to_string();
        self.account_id.clear();
        self.sync_version.clear();
        self.sync_dirty = false;
        self.sync_in_flight = false;
        self.sync_retry_after = None;
        self.reset_token.clear();
        self.pending = None;
        self.tx_page = 0;
        self.rec_page = 0;
        self.editing.clear();
        self.remove_receipt = false;
        self.form_wallets.clear();
        self.form_categories.clear();
        if let Some(ui) = self.ui.upgrade() {
            ui.set_auth_user("Demo lokal".into());
            ui.set_is_demo(true);
            ui.set_auth_view("main".into());
            ui.set_auth_error("".into());
            ui.set_auth_status("Data demo tersimpan hanya di perangkat ini.".into());
            ui.set_auth_password("".into());
            ui.set_auth_code("".into());
            ui.set_notice("".into());
            ui.set_set_backup("".into());
            ui.set_set_restore("".into());
            clear_account_scoped_ui(&ui);
            self.dispatch(&ui, "rep-range", "")?;
            self.refresh_account_models(&ui);
            apply_page(&ui, "dashboard");
            self.refresh(&ui);
        }
        Ok(())
    }

    /// Clear the visible model and return to the signed-out shell.
    pub fn set_signed_out(&mut self) {
        if let Ok(store) = Store::open_in_memory() {
            self.store = store;
        }
        self.data = crate::storage::initial_data();
        self.rev = 1;
        self.db_path.clear();
        self.account_id.clear();
        self.sync_version.clear();
        self.sync_dirty = false;
        self.reset_token.clear();
        self.pending = None;
        self.tx_page = 0;
        self.rec_page = 0;
        self.editing.clear();
        self.remove_receipt = false;
        self.form_wallets.clear();
        self.form_categories.clear();
        if let Some(ui) = self.ui.upgrade() {
            ui.set_auth_user("".into());
            ui.set_is_demo(false);
            ui.set_auth_view("signin".into());
            ui.set_auth_error("".into());
            ui.set_auth_status("".into());
            ui.set_auth_email("".into());
            ui.set_auth_name("".into());
            ui.set_auth_password("".into());
            ui.set_auth_code("".into());
            clear_account_scoped_ui(&ui);
            ui.set_page("dashboard".into());
            self.refresh_account_models(&ui);
            self.refresh(&ui);
        }
    }

    /// Isi awal seluruh tampilan.
    pub fn init(&mut self, ui: &MainWindow) {
        self.today = chrono::Local::now().date_naive();
        // Rentang laporan awal (default dari UI) diisi agar halaman Laporan tidak kosong.
        let _ = self.dispatch(ui, "rep-range", "");
        self.refresh(ui);
    }

    /// Satu aksi dari UI (juga dipakai oleh pengambilan screenshot).
    pub fn act(&mut self, key: &str, arg: &str) {
        self.handle(key, arg);
    }

    /// Memuat ulang dari database (dipakai setelah konflik revisi).
    pub fn reload(&mut self) -> Result<(), String> {
        let (data, rev) = self.store.load()?;
        self.data = data;
        self.rev = rev;
        Ok(())
    }

    /// Menyimpan data baru. Konflik revisi: data dimuat ulang dan `CONFLICT` dikembalikan.
    fn commit(&mut self, new: FinanceData) -> Result<(), String> {
        match self.store.save(&new, self.rev) {
            Ok(rev) => {
                self.data = new;
                self.rev = rev;
                if !self.account_id.is_empty() && !self.sync_version.is_empty() {
                    self.sync_dirty = true;
                    self.start_queued_sync();
                }
                Ok(())
            }
            Err(e) if e.starts_with("Konflik revisi") => {
                self.reload()?;
                self.set_notice(
                    "Data diubah di tempat lain. Data sudah dimuat ulang; ulangi perubahan Anda.",
                );
                Err(CONFLICT.to_string())
            }
            Err(e) => Err(e),
        }
    }

    fn start_queued_sync(&mut self) {
        if !self.sync_dirty
            || self.auth_busy
            || self.account_id.is_empty()
            || self.sync_version.is_empty()
            || self.sync_conflict_account_id == self.account_id
            || self
                .sync_retry_after
                .is_some_and(|deadline| std::time::Instant::now() < deadline)
        {
            return;
        }
        let Some(ui) = self.ui.upgrade() else {
            return;
        };
        self.sync_dirty = false;
        self.sync_in_flight = true;
        self.sync_retry_after = None;
        self.start_auth_job(
            &ui,
            AuthJob::Sync {
                account_id: self.account_id.clone(),
                version: self.sync_version.clone(),
                local: self.data.clone(),
                local_revision: self.rev,
            },
        );
    }

    fn set_notice(&self, text: &str) {
        if let Some(ui) = self.ui.upgrade() {
            ui.set_notice(text.into());
        }
    }

    fn handle(&mut self, key: &str, arg: &str) {
        self.today = chrono::Local::now().date_naive();
        let Some(ui) = self.ui.upgrade() else { return };
        let is_form = !ui.get_form_kind().is_empty();
        let result = self.dispatch(&ui, key, arg);
        match result {
            Ok(()) => {}
            Err(e) if e == CONFLICT => {
                ui.set_form_kind("".into());
            }
            Err(e) if key == "auth-submit" => {
                ui.set_auth_error(e.into());
                ui.set_auth_status("".into());
            }
            Err(e) => {
                if is_form && ui.get_form_kind() != "confirm" {
                    ui.set_form_error(e.into());
                } else {
                    self.set_notice(&e);
                }
            }
        }
        self.refresh(&ui);
    }

    fn dispatch(&mut self, ui: &MainWindow, key: &str, arg: &str) -> Result<(), String> {
        if ui.get_auth_view().as_str() != "main"
            && !matches!(
                key,
                "auth-view"
                    | "auth-submit"
                    | "auth-resend"
                    | "auth-demo"
                    | "auth-logout"
                    | "auth-google"
                    | "sync-now"
                    | "auth-link-google"
                    | "check-update"
            )
        {
            return Ok(());
        }
        if self.auth_busy
            && matches!(
                key,
                "auth-submit"
                    | "auth-resend"
                    | "auth-demo"
                    | "auth-logout"
                    | "auth-google"
                    | "sync-now"
                    | "sync-remote"
                    | "auth-link-google"
                    | "check-update"
            )
        {
            return Err("Permintaan akun masih berjalan. Tunggu hingga selesai.".into());
        }
        match key {
            "nav" => {
                self.tx_page = 0;
                self.rec_page = 0;
                apply_page(ui, arg);
                Ok(())
            }
            "auth-view" => {
                if matches!(arg, "signin" | "register" | "forgot" | "verify" | "reset") {
                    ui.set_auth_view(arg.into());
                    ui.set_auth_error("".into());
                    ui.set_auth_status("".into());
                    ui.set_auth_password("".into());
                    ui.set_auth_code("".into());
                    self.reset_token.clear();
                    Ok(())
                } else {
                    Err("Tampilan akun tidak dikenal.".into())
                }
            }
            "auth-resend" => {
                let email = ui.get_auth_email().to_string();
                let valid = email.len() <= 254
                    && email.split_once('@').is_some_and(|(local, domain)| {
                        !local.is_empty()
                            && domain.contains('.')
                            && !domain.starts_with('.')
                            && !domain.ends_with('.')
                    })
                    && !email.chars().any(char::is_whitespace);
                if !valid {
                    return Err(
                        "Masukkan alamat email yang valid sebelum meminta kode baru.".into(),
                    );
                }
                self.start_auth_job(ui, AuthJob::Forgot { email });
                Ok(())
            }
            "check-update" => {
                self.start_auth_job(ui, AuthJob::CheckUpdate);
                Ok(())
            }
            "gold-spot" => {
                if self.auth_busy {
                    return Err("Tunggu permintaan akun yang sedang berjalan selesai.".into());
                }
                self.start_auth_job(ui, AuthJob::GoldSpot);
                ui.set_inv_spot_busy(true);
                ui.set_inv_spot_error(false);
                ui.set_inv_spot_status("Mengambil harga spot dari layanan FinTrack Web…".into());
                Ok(())
            }
            "auth-demo" => self.set_demo(),
            "account-photo-clear" => {
                if self.account_id.is_empty() {
                    return Err("Masuk ke akun untuk mengubah foto profil.".into());
                }
                self.start_auth_job(
                    ui,
                    AuthJob::SetAccountPhoto {
                        account_id: self.account_id.clone(),
                        image: None,
                    },
                );
                Ok(())
            }
            "auth-submit" => {
                let email = ui.get_auth_email().trim().to_string();
                let password = ui.get_auth_password().to_string();
                let valid_email = email.len() <= 254
                    && email.split_once('@').is_some_and(|(local, domain)| {
                        !local.is_empty()
                            && domain.contains('.')
                            && !domain.starts_with('.')
                            && !domain.ends_with('.')
                    })
                    && !email.chars().any(char::is_whitespace);
                if arg != "verify" && !valid_email {
                    return Err("Masukkan alamat email yang valid.".into());
                }
                if (arg == "register" || arg == "reset")
                    && (password.len() < 8 || password.len() > 72)
                {
                    return Err("Kata sandi harus berisi 8 sampai 72 karakter.".into());
                }
                if arg == "signin" && (password.is_empty() || password.len() > 128) {
                    return Err("Masukkan kata sandi akun Anda.".into());
                }
                if arg == "register" && ui.get_auth_name().trim().is_empty() {
                    return Err("Masukkan nama Anda.".into());
                }
                if arg == "verify" {
                    let code = ui.get_auth_code();
                    if code.len() != 6 || !code.bytes().all(|byte| byte.is_ascii_digit()) {
                        return Err("Kode verifikasi harus terdiri dari enam angka.".into());
                    }
                }
                let job = match arg {
                    "signin" => AuthJob::Login { email, password },
                    "register" => AuthJob::Register {
                        name: ui.get_auth_name().trim().to_string(),
                        email,
                        password,
                    },
                    "forgot" => AuthJob::Forgot { email },
                    "verify" => AuthJob::Verify {
                        email,
                        otp: ui.get_auth_code().trim().to_string(),
                    },
                    "reset" => AuthJob::Reset {
                        email,
                        token: self.reset_token.clone(),
                        password,
                    },
                    _ => return Err("Tahap akun tidak dikenal.".into()),
                };
                self.start_auth_job(ui, job);
                Ok(())
            }
            "auth-logout" => {
                self.start_auth_job(ui, AuthJob::Logout);
                self.set_signed_out();
                Ok(())
            }
            "auth-google" => {
                self.start_auth_job(ui, AuthJob::GoogleSignIn);
                Ok(())
            }
            "sync-now" => {
                if self.account_id.is_empty() {
                    return Err("Masuk ke akun untuk menggunakan sinkronisasi.".into());
                }
                self.sync_conflict_account_id.clear();
                self.sync_dirty = false;
                self.start_auth_job(
                    ui,
                    AuthJob::Sync {
                        account_id: self.account_id.clone(),
                        version: self.sync_version.clone(),
                        local: self.data.clone(),
                        local_revision: self.rev,
                    },
                );
                Ok(())
            }
            "sync-remote" => {
                if self.account_id.is_empty() {
                    return Err("Masuk ke akun untuk mengambil data cloud.".into());
                }
                self.sync_dirty = false;
                self.start_auth_job(ui, AuthJob::SyncRemote);
                Ok(())
            }
            "auth-link-google" => {
                if self.account_id.is_empty() {
                    return Err("Masuk ke akun sebelum menautkan Google.".into());
                }
                self.start_auth_job(
                    ui,
                    AuthJob::GoogleLink {
                        account_id: self.account_id.clone(),
                    },
                );
                Ok(())
            }
            "print" => {
                let (_, path) = picked_path_arg(arg).ok_or("Lokasi ekspor tidak diterima.")?;
                let current = month_key(self.today);
                let part = FinanceData {
                    wallets: self.data.wallets.clone(),
                    entries: self
                        .data
                        .entries
                        .iter()
                        .filter(|e| e.date.starts_with(&current))
                        .cloned()
                        .collect(),
                    name: self.data.name.clone(),
                    ..FinanceData::default()
                };
                let bytes = crate::exports::pdf(&part);
                let path = self.export_bytes_to(&path, &bytes, "pdf")?;
                self.set_notice(&format!("Laporan PDF disimpan di {}", path.display()));
                Ok(())
            }
            "notice-close" => {
                ui.set_notice("".into());
                Ok(())
            }
            "close" => {
                ui.set_form_kind("".into());
                ui.set_form_error("".into());
                self.pending = None;
                self.remove_receipt = false;
                Ok(())
            }
            "confirm-yes" => self.confirm_yes(),
            // ----- Transaksi -----
            "new-entry" => self.open_entry(ui, None, None),
            "entry-kind" => {
                let kind: i32 = arg.parse().unwrap_or(0);
                ui.set_f_kind(kind);
                let cats = self.categories_for(kind);
                self.form_categories = cats.clone();
                ui.set_f_category_opts(strs(&cats));
                ui.set_f_category(0);
                if kind == 2 && ui.get_f_target() == ui.get_f_wallet() {
                    ui.set_f_target(if self.form_wallets.len() > 1 { 1 } else { 0 });
                }
                Ok(())
            }
            "entry-save" => self.save_entry(ui),
            "tx-search" | "tx-filter" => {
                if key == "tx-search" {
                    ui.set_tx_search(arg.into());
                }
                self.tx_page = 0;
                Ok(())
            }
            "tx-prev" => {
                self.tx_page = self.tx_page.saturating_sub(1);
                Ok(())
            }
            "tx-next" => {
                self.tx_page += 1;
                Ok(())
            }
            "tx-csv" => {
                let (_, path) = picked_path_arg(arg).ok_or("Lokasi ekspor tidak diterima.")?;
                let selected = self.filtered_transaction_entries(ui);
                let mut part = self.data.clone();
                let ids: std::collections::HashSet<&str> =
                    selected.iter().map(|entry| entry.id.as_str()).collect();
                part.entries.retain(|entry| ids.contains(entry.id.as_str()));
                let p = self.export_bytes_to(
                    &path,
                    format!("\u{feff}{}", finance::export_csv(&part)).as_bytes(),
                    "csv",
                )?;
                self.set_notice(&format!(
                    "{} transaksi hasil filter disimpan ke {}",
                    selected.len(),
                    p.display()
                ));
                Ok(())
            }
            "tx-edit" => self.open_entry(ui, Some(arg), None),
            "tx-del" => self.ask_delete(
                ui,
                Pending::Entry(arg.into()),
                "Hapus transaksi ini? Saldo dompet akan dihitung ulang.",
            ),
            "entry-receipt-remove" => {
                let entry = self
                    .data
                    .entries
                    .iter()
                    .find(|e| e.id == arg)
                    .ok_or("Transaksi tidak ditemukan.")?;
                if entry.receipt.is_none() {
                    return Err("Transaksi ini tidak memiliki struk.".into());
                }
                self.remove_receipt = true;
                ui.set_f_has_receipt(false);
                ui.set_f_receipt_path("".into());
                Ok(())
            }
            "entry-receipt-export" => {
                let (entry_id, path) =
                    picked_path_arg(arg).ok_or("Lokasi ekspor tidak diterima.")?;
                let entry = self
                    .data
                    .entries
                    .iter()
                    .find(|e| e.id == entry_id)
                    .ok_or("Transaksi tidak ditemukan.")?;
                let receipt = entry
                    .receipt
                    .as_ref()
                    .ok_or("Transaksi ini tidak memiliki struk.")?;
                let bytes = decode_hex_bytes(&receipt.data_hex)?;
                let expected_ext = match receipt.mime.as_str() {
                    "image/png" => "png",
                    "image/jpeg" => "jpg",
                    "image/webp" => "webp",
                    _ => return Err("Jenis struk tidak didukung.".into()),
                };
                if path
                    .extension()
                    .and_then(|x| x.to_str())
                    .is_none_or(|x| !x.eq_ignore_ascii_case(expected_ext))
                {
                    return Err(format!(
                        "Pilih nama berkas dengan ekstensi .{expected_ext}."
                    ));
                }
                let path = self.export_bytes_to(&path, &bytes, expected_ext)?;
                self.set_notice(&format!("Struk disimpan di {}", path.display()));
                Ok(())
            }
            // ----- Dompet -----
            "new-wallet" => self.open_wallet(ui, None, 0),
            "wallet-edit" => self.open_wallet(ui, Some(arg), 0),
            "wallet-save" => self.save_wallet(ui),
            "wallet-archive" => {
                let mut next = self.data.clone();
                let w = next
                    .wallets
                    .iter_mut()
                    .find(|w| w.id == arg)
                    .ok_or("Dompet tidak ditemukan.")?;
                if w.investment_asset == Some(InvestmentAsset::Gold) {
                    return Err("Dompet emas dikelola melalui halaman investasi.".into());
                }
                w.archived = !w.archived;
                self.commit(next)
            }
            "wallet-del" => self.ask_delete(
                ui,
                Pending::Wallet(arg.into()),
                "Hapus dompet ini? Dompet yang masih dipakai transaksi tidak dapat dihapus.",
            ),
            // ----- Anggaran -----
            "new-budget" => self.open_budget(ui, None),
            "budget-edit" => self.open_budget(ui, Some(arg)),
            "budget-save" => self.save_budget(ui),
            "budget-del" => self.ask_delete(ui, Pending::Budget(arg.into()), "Hapus anggaran ini?"),
            // ----- Investasi -----
            "new-saving" => self.open_wallet(ui, None, 4),
            "saving-edit" => self.open_wallet(ui, Some(arg), 4),
            "saving-del" => self.ask_delete(
                ui,
                Pending::Wallet(arg.into()),
                "Hapus simpanan ini? Simpanan yang masih berisi transaksi tidak dapat dihapus.",
            ),
            "new-gold" => self.open_gold(ui, None),
            "gold-edit" => self.open_gold(ui, Some(arg)),
            "gold-save" => self.save_gold(ui),
            "gold-movement" => self.open_gold_movement(ui, arg),
            "gold-movement-save" => self.save_gold_movement(ui),
            "gold-del" => {
                self.ask_delete(ui, Pending::Wallet(arg.into()), "Hapus dompet emas ini?")
            }
            "saving-deposit" => self.open_transfer(ui, arg, false),
            "saving-withdraw" => self.open_transfer(ui, arg, true),
            // ----- Tagihan berulang -----
            "new-recurring" => self.open_recurring(ui, None),
            "rec-edit" => self.open_recurring(ui, Some(arg)),
            "recurring-save" => self.save_recurring(ui),
            "rec-toggle" => {
                let mut next = self.data.clone();
                let r = next
                    .recurring
                    .iter_mut()
                    .find(|r| r.id == arg)
                    .ok_or("Jadwal tidak ditemukan.")?;
                r.active = !r.active;
                self.commit(next)
            }
            "rec-del" => self.ask_delete(ui, Pending::Recurring(arg.into()), "Hapus jadwal ini?"),
            "rec-now" => self.record_due(arg),
            "rec-filter" => {
                self.rec_page = 0;
                Ok(())
            }
            "rec-prev" => {
                self.rec_page = self.rec_page.saturating_sub(1);
                Ok(())
            }
            "rec-next" => {
                self.rec_page += 1;
                Ok(())
            }
            // ----- Laporan -----
            "rep-range" => {
                let idx = ui.get_rep_range_idx();
                let months = [1, 3, 6, 12].get(idx as usize).copied().unwrap_or(1);
                let end = self.today;
                let start = shift_months(end, -(months - 1));
                ui.set_rep_start(start.format("%Y-%m-%d").to_string().into());
                ui.set_rep_end(end.format("%Y-%m-%d").to_string().into());
                Ok(())
            }
            "rep-date" => Ok(()),
            "rep-csv" => {
                let (_, path) = picked_path_arg(arg).ok_or("Lokasi ekspor tidak diterima.")?;
                let part = self.report_data(ui)?;
                let p = self.export_bytes_to(
                    &path,
                    format!("\u{feff}{}", finance::export_csv(&part)).as_bytes(),
                    "csv",
                )?;
                ui.set_rep_status(format!("Laporan CSV disimpan di {}", p.display()).into());
                Ok(())
            }
            "rep-xlsx" => {
                let (_, path) = picked_path_arg(arg).ok_or("Lokasi ekspor tidak diterima.")?;
                let part = self.report_data(ui)?;
                let bytes = crate::exports::xlsx(&part);
                let p = self.export_bytes_to(&path, &bytes, "xlsx")?;
                ui.set_rep_status(format!("Laporan Excel disimpan di {}", p.display()).into());
                Ok(())
            }
            "rep-pdf" => {
                let (_, path) = picked_path_arg(arg).ok_or("Lokasi ekspor tidak diterima.")?;
                let part = self.report_data(ui)?;
                let bytes = crate::exports::pdf(&part);
                let p = self.export_bytes_to(&path, &bytes, "pdf")?;
                ui.set_rep_status(format!("Laporan PDF disimpan di {}", p.display()).into());
                Ok(())
            }
            "rec-ics" => {
                let (item_id, path) =
                    picked_path_arg(arg).ok_or("Lokasi ekspor tidak diterima.")?;
                let recurring = self
                    .data
                    .recurring
                    .iter()
                    .find(|r| r.id == item_id)
                    .ok_or("Pilih jadwal yang akan diekspor ke kalender.")?;
                let text = crate::exports::ics(recurring);
                let path = self.export_bytes_to(&path, text.as_bytes(), "ics")?;
                self.set_notice(&format!("Jadwal kalender disimpan di {}", path.display()));
                Ok(())
            }
            // ----- Pengaturan -----
            "set-name" => {
                let name = arg.trim();
                if name.is_empty() {
                    return Err("Nama tampilan wajib diisi.".into());
                }
                if name.chars().count() > 60 {
                    return Err("Nama tampilan maksimal 60 karakter.".into());
                }
                let mut next = self.data.clone();
                next.name = name.to_string();
                self.commit(next)?;
                self.set_notice("Nama tampilan disimpan.");
                Ok(())
            }
            "set-backup" => {
                let path = PathBuf::from(arg.trim());
                if arg.trim().is_empty() {
                    return Err("Isi lokasi file cadangan terlebih dahulu.".into());
                }
                require_json_path(&path)?;
                if let Some(parent) = path.parent() {
                    std::fs::create_dir_all(parent)
                        .map_err(|e| format!("Gagal membuat folder: {e}"))?;
                }
                let theme = if ui.global::<crate::Theme>().get_dark() {
                    "dark"
                } else {
                    "light"
                };
                let exported_at = chrono::Utc::now().to_rfc3339();
                let json = crate::web_data::export_web_backup(&self.data, theme, &exported_at)
                    .or_else(|_| serde_json::to_vec(&self.data).map_err(|e| e.to_string()))?;
                if json.len() > crate::model::MAX_BACKUP_BYTES {
                    return Err("Cadangan terlalu besar.".into());
                }
                use std::io::Write;
                let mut file = std::fs::OpenOptions::new()
                    .write(true)
                    .create_new(true)
                    .open(&path)
                    .map_err(|e| {
                        format!("Gagal membuat cadangan baru (file tidak boleh ditimpa): {e}")
                    })?;
                file.write_all(&json)
                    .map_err(|e| format!("Gagal menulis cadangan: {e}"))?;
                self.set_notice(&format!("Cadangan disimpan di {}", path.display()));
                Ok(())
            }
            "set-restore" => {
                let path = PathBuf::from(arg.trim());
                require_json_path(&path)?;
                let metadata =
                    std::fs::metadata(&path).map_err(|e| format!("Gagal membaca file: {e}"))?;
                if metadata.len() > crate::model::MAX_BACKUP_BYTES as u64 {
                    return Err("File cadangan terlalu besar.".into());
                }
                use std::io::Read;
                let mut bytes = Vec::new();
                std::fs::File::open(&path)
                    .map_err(|e| format!("Gagal membaca file: {e}"))?
                    .take(crate::model::MAX_BACKUP_BYTES as u64 + 1)
                    .read_to_end(&mut bytes)
                    .map_err(|e| format!("Gagal membaca file: {e}"))?;
                if bytes.len() > crate::model::MAX_BACKUP_BYTES {
                    return Err("File cadangan terlalu besar.".into());
                }
                let restored = match serde_json::from_slice::<serde_json::Value>(&bytes)
                    .map_err(|e| format!("File cadangan tidak valid: {e}"))?
                {
                    value if value.get("format").is_some() => {
                        crate::web_data::import_web_backup(&bytes)?
                    }
                    value => serde_json::from_value::<FinanceData>(value.clone())
                        .or_else(|_| crate::web_data::from_web(value))
                        .map_err(|e| format!("File cadangan tidak valid: {e}"))?,
                };
                let mut restored = restored;
                validate(&restored)?;
                crate::model::migrate_v2_gold(&mut restored)?;
                validate(&restored)?;
                self.pending = Some(Pending::Restore(Box::new(restored), path));
                ui.set_f_confirm_msg(
                    "Pulihkan cadangan ini dan ganti seluruh data demo saat ini?".into(),
                );
                ui.set_f_confirm_label("Pulihkan".into());
                ui.set_form_error("".into());
                ui.set_form_title("Konfirmasi pemulihan".into());
                ui.set_form_kind("confirm".into());
                Ok(())
            }
            "set-export-all" => {
                let (_, path) = picked_path_arg(arg).ok_or("Lokasi ekspor tidak diterima.")?;
                let p = self.export_bytes_to(
                    &path,
                    format!("\u{feff}{}", finance::export_csv(&self.data)).as_bytes(),
                    "csv",
                )?;
                self.set_notice(&format!(
                    "CSV seluruh transaksi disimpan di {}",
                    p.display()
                ));
                Ok(())
            }
            "set-cat-add" => {
                let name = arg.trim();
                if name.is_empty() {
                    return Err("Nama kategori tidak boleh kosong.".into());
                }
                if name.chars().count() > 40 {
                    return Err("Nama kategori maksimal 40 karakter.".into());
                }
                if self
                    .all_categories()
                    .iter()
                    .any(|c| c.eq_ignore_ascii_case(name))
                {
                    return Err("Kategori itu sudah ada.".into());
                }
                let mut next = self.data.clone();
                next.categories.push(name.to_string());
                self.commit(next)?;
                ui.set_set_cat_input("".into());
                Ok(())
            }
            "set-cat-del" => {
                let mut next = self.data.clone();
                next.categories.retain(|c| c != arg);
                self.commit(next)
            }
            _ => Ok(()),
        }
    }

    // ===================== Kategori =====================

    fn categories_for(&self, kind: i32) -> Vec<String> {
        let base: Vec<&str> = if kind == 1 {
            INCOME_CATS.to_vec()
        } else if kind == 2 {
            vec!["Lainnya"]
        } else {
            EXPENSE_CATS.to_vec()
        };
        let mut out: Vec<String> = base.iter().map(|s| s.to_string()).collect();
        for c in &self.data.categories {
            if !out.contains(c) {
                out.push(c.clone());
            }
        }
        out
    }

    /// Semua kategori yang dikenal: bawaan, khusus, dan yang pernah dipakai.
    fn all_categories(&self) -> Vec<String> {
        let mut out: Vec<String> = EXPENSE_CATS
            .iter()
            .chain(INCOME_CATS.iter())
            .map(|s| s.to_string())
            .collect();
        for c in self
            .data
            .categories
            .iter()
            .chain(self.data.entries.iter().map(|e| &e.category))
            .chain(self.data.budgets.iter().map(|b| &b.category))
        {
            if !out.contains(c) {
                out.push(c.clone());
            }
        }
        out
    }

    // ===================== Dompet =====================

    fn open_gold(&mut self, ui: &MainWindow, id: Option<&str>) -> Result<(), String> {
        let existing = id.and_then(|id| {
            self.data.wallets.iter().find(|wallet| {
                wallet.id == id && wallet.investment_asset == Some(InvestmentAsset::Gold)
            })
        });
        self.editing = id.unwrap_or("").to_string();
        ui.set_f_gold_name(existing.map(|g| g.name.as_str()).unwrap_or("").into());
        ui.set_f_gold_grams(
            existing
                .map(|g| format_grams_micros(finance::gold_wallet_micrograms(&self.data, &g.id)))
                .unwrap_or_default()
                .into(),
        );
        ui.set_f_gold_cost(
            existing
                .and_then(|g| g.gold_cost_per_gram)
                .map(group_digits)
                .unwrap_or_default()
                .into(),
        );
        ui.set_f_gold_quote(
            existing
                .and_then(|g| g.gold_quote_per_gram)
                .map(group_digits)
                .unwrap_or_default()
                .into(),
        );
        ui.set_f_gold_target(
            existing
                .and_then(|g| g.goal)
                .map(group_digits)
                .unwrap_or_default()
                .into(),
        );
        ui.set_form_title(
            if self.editing.is_empty() {
                "Tambah Investasi Emas"
            } else {
                "Ubah Investasi Emas"
            }
            .into(),
        );
        ui.set_form_error("".into());
        ui.set_form_kind("gold".into());
        Ok(())
    }

    fn save_gold(&mut self, ui: &MainWindow) -> Result<(), String> {
        let name: String = ui.get_f_gold_name().trim().chars().take(80).collect();
        if name.is_empty() {
            return Err("Nama aset emas wajib diisi.".into());
        }
        let grams_micros = parse_grams_micros_with_zero(&ui.get_f_gold_grams(), true)?;
        let cost_per_gram = if ui.get_f_gold_cost().trim().is_empty() {
            None
        } else {
            Some(parse_amount(&ui.get_f_gold_cost())?)
        };
        let quote_per_gram = parse_amount(&ui.get_f_gold_quote())?;
        if cost_per_gram.is_some_and(|cost| cost <= 0) || quote_per_gram <= 0 {
            return Err("Harga dan quote per gram harus lebih dari nol.".into());
        }
        let goal_text = ui.get_f_gold_target().to_string();
        let goal = if goal_text.trim().is_empty() {
            None
        } else {
            Some(parse_amount(&goal_text)?)
        };
        if goal.is_some_and(|value| value <= 0) {
            return Err("Target nilai emas harus lebih dari nol.".into());
        }
        let mut next = self.data.clone();
        if self.editing.is_empty() {
            let id = new_id("gold-wallet");
            next.wallets.push(Wallet {
                id,
                name,
                kind: WalletKind::Investment,
                opening_balance: 0,
                color: "#d9a441".into(),
                archived: false,
                web_archived_present: false,
                preferred_wallet_id: None,
                goal,
                investment_asset: Some(InvestmentAsset::Gold),
                opening_gold_micros: grams_micros,
                gold_quote_per_gram: Some(quote_per_gram),
                gold_cost_per_gram: cost_per_gram,
            });
        } else {
            let wallet = next
                .wallets
                .iter_mut()
                .find(|w| w.id == self.editing && w.investment_asset == Some(InvestmentAsset::Gold))
                .ok_or("Dompet emas tidak ditemukan.")?;
            if grams_micros != finance::gold_wallet_micrograms(&self.data, &wallet.id) {
                return Err("Saldo emas diubah lewat mutasi deposit atau penarikan.".into());
            }
            wallet.name = name;
            wallet.goal = goal;
            wallet.gold_quote_per_gram = Some(quote_per_gram);
            wallet.gold_cost_per_gram = cost_per_gram.or(wallet.gold_cost_per_gram);
        }
        self.commit(next)?;
        ui.set_form_kind("".into());
        ui.set_form_error("".into());
        Ok(())
    }

    fn open_gold_movement(&mut self, ui: &MainWindow, wallet_id: &str) -> Result<(), String> {
        if !self
            .data
            .wallets
            .iter()
            .any(|w| w.id == wallet_id && w.investment_asset == Some(InvestmentAsset::Gold))
        {
            return Err("Dompet emas tidak ditemukan.".into());
        }
        self.gold_movement_wallet_id = wallet_id.to_string();
        self.gold_movement_wallets = self
            .data
            .wallets
            .iter()
            .filter(|w| !w.archived && w.investment_asset != Some(InvestmentAsset::Gold))
            .map(|w| w.id.clone())
            .collect();
        let mut options = vec!["Tanpa tautan".to_string()];
        options.extend(
            self.gold_movement_wallets
                .iter()
                .map(|id| format!("{} ({id})", self.wallet_name(id))),
        );
        ui.set_f_gold_movement_wallet_opts(strs(&options));
        ui.set_f_gold_movement_wallet_idx(0);
        ui.set_f_gold_movement_kind(0);
        ui.set_f_gold_movement_grams("".into());
        ui.set_f_gold_movement_date(self.today.format("%Y-%m-%d").to_string().into());
        ui.set_form_title("Mutasi emas".into());
        ui.set_form_error("".into());
        ui.set_form_kind("gold-movement".into());
        Ok(())
    }

    fn save_gold_movement(&mut self, ui: &MainWindow) -> Result<(), String> {
        let micrograms = parse_grams_micros(&ui.get_f_gold_movement_grams())?;
        let date = ui.get_f_gold_movement_date().to_string();
        if parse_date(&date).is_none() {
            return Err("Tanggal mutasi emas tidak valid.".into());
        }
        let kind = match ui.get_f_gold_movement_kind() {
            1 => GoldMovementKind::Withdrawal,
            _ => GoldMovementKind::Deposit,
        };
        let selected = ui.get_f_gold_movement_wallet_idx() as usize;
        let related_wallet = if selected == 0 {
            None
        } else {
            Some(
                self.gold_movement_wallets
                    .get(selected - 1)
                    .ok_or("Dompet tautan tidak valid.")?
                    .clone(),
            )
        };
        let movement = GoldMovement {
            id: new_id("gold-movement"),
            wallet_id: self.gold_movement_wallet_id.clone(),
            kind,
            micrograms,
            date,
            funding_wallet_id: if kind == GoldMovementKind::Deposit {
                related_wallet.clone()
            } else {
                None
            },
            destination_wallet_id: if kind == GoldMovementKind::Withdrawal {
                related_wallet
            } else {
                None
            },
            note: None,
        };
        let mut next = self.data.clone();
        next.gold_movements.push(movement);
        self.commit(next)?;
        ui.set_form_kind("".into());
        ui.set_form_error("".into());
        Ok(())
    }

    fn active_wallet_ids(&self) -> Vec<String> {
        self.data
            .wallets
            .iter()
            .filter(|w| !w.archived && w.investment_asset != Some(InvestmentAsset::Gold))
            .map(|w| w.id.clone())
            .collect()
    }

    fn wallet_name(&self, id: &str) -> String {
        self.data
            .wallets
            .iter()
            .find(|w| w.id == id)
            .map(|w| w.name.clone())
            .unwrap_or_else(|| "-".into())
    }

    fn open_entry(
        &mut self,
        ui: &MainWindow,
        id: Option<&str>,
        prefill: Option<(i32, String, String)>,
    ) -> Result<(), String> {
        let mut wallets = self.active_wallet_ids();
        let existing = id.and_then(|id| self.data.entries.iter().find(|e| e.id == id).cloned());
        if let Some(e) = &existing {
            if !wallets.contains(&e.wallet_id) {
                wallets.push(e.wallet_id.clone());
            }
            if let Some(t) = &e.target_wallet_id {
                if !wallets.contains(t) {
                    wallets.push(t.clone());
                }
            }
        }
        if wallets.is_empty() {
            return Err("Tambahkan dompet terlebih dahulu sebelum mencatat transaksi.".into());
        }
        self.form_wallets = wallets.clone();
        let names: Vec<String> = wallets.iter().map(|id| self.wallet_name(id)).collect();
        self.editing = id.unwrap_or("").to_string();

        let (kind, title, amount, date, note, wallet_id, target_id, category) =
            match (&existing, &prefill) {
                (Some(e), _) => (
                    match e.kind {
                        EntryKind::Income => 1,
                        EntryKind::Expense => 0,
                        EntryKind::Transfer => 2,
                    },
                    e.title.clone(),
                    group_digits(e.amount),
                    e.date.clone(),
                    e.note.clone().unwrap_or_default(),
                    e.wallet_id.clone(),
                    e.target_wallet_id.clone().unwrap_or_default(),
                    e.category.clone(),
                ),
                (None, Some((k, w, t))) => (
                    *k,
                    String::new(),
                    String::new(),
                    self.today.format("%Y-%m-%d").to_string(),
                    String::new(),
                    w.clone(),
                    t.clone(),
                    String::new(),
                ),
                _ => (
                    0,
                    String::new(),
                    String::new(),
                    self.today.format("%Y-%m-%d").to_string(),
                    String::new(),
                    wallets[0].clone(),
                    String::new(),
                    String::new(),
                ),
            };
        let cats = self.categories_for(kind);
        let cat_idx = cats.iter().position(|c| *c == category).unwrap_or(0);
        let idx_of = |id: &str| wallets.iter().position(|w| w == id).unwrap_or(0) as i32;
        let target_idx = if target_id.is_empty() {
            if wallets.len() > 1 {
                1
            } else {
                0
            }
        } else {
            idx_of(&target_id)
        };
        self.form_categories = cats.clone();

        ui.set_f_id(self.editing.clone().into());
        ui.set_f_kind(kind);
        ui.set_f_title(title.into());
        ui.set_f_amount(amount.into());
        ui.set_f_date(date.into());
        ui.set_f_note(note.into());
        ui.set_f_receipt_path("".into());
        self.remove_receipt = false;
        ui.set_f_has_receipt(existing.as_ref().is_some_and(|e| e.receipt.is_some()));
        ui.set_f_wallet_opts(strs(&names));
        ui.set_f_wallet(idx_of(&wallet_id));
        ui.set_f_target(target_idx);
        ui.set_f_category_opts(strs(&cats));
        ui.set_f_category(cat_idx as i32);
        ui.set_form_title(
            if self.editing.is_empty() {
                "Catat Transaksi Baru"
            } else {
                "Ubah Catat Transaksi"
            }
            .into(),
        );
        ui.set_form_error("".into());
        ui.set_form_kind("entry".into());
        Ok(())
    }

    fn save_entry(&mut self, ui: &MainWindow) -> Result<(), String> {
        let kind = match ui.get_f_kind() {
            1 => EntryKind::Income,
            2 => EntryKind::Transfer,
            _ => EntryKind::Expense,
        };
        let amount = parse_amount(&ui.get_f_amount())?;
        if amount <= 0 {
            return Err("Nominal harus lebih dari nol.".into());
        }
        let date_text = ui.get_f_date().to_string();
        if parse_date(&date_text).is_none() {
            return Err("Tanggal tidak valid. Gunakan format YYYY-MM-DD.".into());
        }
        let wi = ui.get_f_wallet() as usize;
        let wallet_id = self
            .form_wallets
            .get(wi)
            .cloned()
            .ok_or("Pilih dompet asal.")?;
        let (target_id, category) = match kind {
            EntryKind::Transfer => {
                let ti = ui.get_f_target() as usize;
                let t = self
                    .form_wallets
                    .get(ti)
                    .cloned()
                    .ok_or("Pilih dompet tujuan.")?;
                if t == wallet_id {
                    return Err("Dompet tujuan harus berbeda dari dompet asal.".into());
                }
                (Some(t), "Lainnya".to_string())
            }
            _ => {
                let c = self
                    .form_categories
                    .get(ui.get_f_category() as usize)
                    .cloned()
                    .unwrap_or_else(|| "Lainnya".into());
                (None, c)
            }
        };
        let mut title: String = ui.get_f_title().trim().chars().take(100).collect();
        if title.is_empty() {
            title = if kind == EntryKind::Transfer {
                "Transfer antar dompet".into()
            } else {
                "Transaksi".into()
            };
        }
        let note: String = ui.get_f_note().trim().chars().take(500).collect();
        let id = if self.editing.is_empty() {
            new_id("entry")
        } else {
            self.editing.clone()
        };
        let mut receipt = if self.remove_receipt {
            None
        } else {
            self.data
                .entries
                .iter()
                .find(|e| e.id == id)
                .and_then(|e| e.receipt.clone())
        };
        let receipt_path = ui.get_f_receipt_path().trim().to_string();
        if !receipt_path.is_empty() {
            let path = PathBuf::from(&receipt_path);
            let filename = path
                .file_name()
                .and_then(|n| n.to_str())
                .filter(|name| !name.is_empty())
                .ok_or("Lokasi struk tidak valid.")?
                .chars()
                .take(120)
                .collect::<String>();
            let extension = path
                .extension()
                .and_then(|x| x.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if !matches!(extension.as_str(), "png" | "jpg" | "jpeg" | "webp") {
                return Err("Ekstensi struk harus PNG, JPG, JPEG, atau WebP.".into());
            }
            let metadata = std::fs::symlink_metadata(&path)
                .map_err(|e| format!("Gagal memeriksa struk: {e}"))?;
            if !metadata.file_type().is_file() {
                return Err("Struk harus berupa berkas gambar biasa.".into());
            }
            if metadata.len() > MAX_ATTACHMENT_BYTES as u64 {
                return Err("Ukuran struk maksimal 5 MB.".into());
            }
            use std::io::Read;
            let file =
                std::fs::File::open(&path).map_err(|e| format!("Gagal membaca struk: {e}"))?;
            let mut bytes = Vec::new();
            file.take((MAX_ATTACHMENT_BYTES + 1) as u64)
                .read_to_end(&mut bytes)
                .map_err(|e| format!("Gagal membaca struk: {e}"))?;
            if bytes.len() > MAX_ATTACHMENT_BYTES {
                return Err("Ukuran struk maksimal 5 MB.".into());
            }
            let mime =
                receipt_mime(&bytes).ok_or("Struk harus berupa gambar PNG, JPEG, atau WebP.")?;
            receipt = Some(ReceiptAttachment {
                filename,
                mime: mime.into(),
                data_hex: hex_bytes(&bytes),
            });
        }
        let web_fields = self.data.entries.iter().find(|existing| existing.id == id);
        let web_receipt_empty =
            receipt.is_none() && web_fields.is_some_and(|existing| existing.web_receipt_empty);
        let entry = Entry {
            id: id.clone(),
            kind,
            amount,
            wallet_id,
            target_wallet_id: target_id,
            category,
            title,
            note: if note.is_empty() { None } else { Some(note) },
            date: date_text,
            receipt,
            web_receipt_empty,
            investment_grams_micros: web_fields
                .and_then(|existing| existing.investment_grams_micros),
            investment_cost_basis: web_fields.and_then(|existing| existing.investment_cost_basis),
            gold_movement: web_fields.and_then(|existing| existing.gold_movement),
            gold_source_wallet_id: web_fields
                .and_then(|existing| existing.gold_source_wallet_id.clone()),
        };
        let mut next = self.data.clone();
        match next.entries.iter_mut().find(|e| e.id == id) {
            Some(slot) => *slot = entry,
            None => next.entries.push(entry),
        }
        self.commit(next)?;
        self.remove_receipt = false;
        ui.set_form_kind("".into());
        ui.set_form_error("".into());
        Ok(())
    }

    fn open_wallet(
        &mut self,
        ui: &MainWindow,
        id: Option<&str>,
        kind_default: i32,
    ) -> Result<(), String> {
        self.editing = id.unwrap_or("").to_string();
        let w = id.and_then(|id| self.data.wallets.iter().find(|w| w.id == id).cloned());
        if w.as_ref()
            .is_some_and(|wallet| wallet.investment_asset == Some(InvestmentAsset::Gold))
        {
            return Err("Dompet emas diubah melalui formulir investasi emas.".into());
        }
        let (kind, name, color, opening, goal) = match &w {
            Some(w) => (
                wkind_index(w.kind),
                w.name.clone(),
                w.color.clone(),
                group_digits(w.opening_balance),
                w.goal.map(group_digits).unwrap_or_default(),
            ),
            None => (
                kind_default,
                String::new(),
                "#6b9071".to_string(),
                "0".to_string(),
                String::new(),
            ),
        };
        ui.set_f_wkind(kind);
        ui.set_f_name(name.into());
        ui.set_f_color(color.into());
        ui.set_f_opening(opening.into());
        ui.set_f_goal(goal.into());
        ui.set_form_error("".into());
        let title = match (&w, kind) {
            (Some(_), 4) => "Ubah Simpanan",
            (None, 4) => "Buat Simpanan",
            (Some(_), _) => "Ubah Dompet",
            _ => "Tambah Dompet",
        };
        ui.set_form_title(title.into());
        ui.set_form_kind("wallet".into());
        Ok(())
    }

    fn save_wallet(&mut self, ui: &MainWindow) -> Result<(), String> {
        let name = ui.get_f_name().trim().to_string();
        if name.is_empty() {
            return Err("Nama dompet wajib diisi.".into());
        }
        if name.chars().count() > 60 {
            return Err("Nama dompet maksimal 60 karakter.".into());
        }
        let color = ui.get_f_color().trim().to_string();
        let valid_hex = color.len() == 7
            && color.starts_with('#')
            && color[1..].chars().all(|c| c.is_ascii_hexdigit());
        if !valid_hex {
            return Err("Warna harus berformat #rrggbb, contoh #375534.".into());
        }
        let kind = wkind_from(ui.get_f_wkind());
        let opening = parse_amount(&ui.get_f_opening())?;
        let goal_text = ui.get_f_goal().to_string();
        let goal = if kind == WalletKind::Investment && !goal_text.trim().is_empty() {
            let g = parse_amount(&goal_text)?;
            if g <= 0 {
                return Err("Target dana harus lebih dari nol.".into());
            }
            Some(g)
        } else {
            None
        };
        let mut next = self.data.clone();
        if self.editing.is_empty() {
            let id = new_id("wallet");
            next.wallets.push(Wallet {
                id: id.clone(),
                name: name.clone(),
                kind,
                opening_balance: 0,
                color,
                archived: false,
                web_archived_present: false,
                preferred_wallet_id: None,
                goal,
                investment_asset: None,
                opening_gold_micros: 0,
                gold_quote_per_gram: None,
                gold_cost_per_gram: None,
            });
            if opening != 0 {
                // Spec: saldo awal dicatat sebagai transaksi pemasukan "Saldo Awal".
                let date = self.today.format("%Y-%m-%d").to_string();
                let entry_id = new_id("entry");
                if opening > 0 {
                    next.entries.push(Entry {
                        id: entry_id,
                        kind: EntryKind::Income,
                        amount: opening,
                        wallet_id: id,
                        target_wallet_id: None,
                        category: "Lainnya".into(),
                        title: "Saldo Awal".into(),
                        note: None,
                        date,
                        receipt: None,
                        investment_grams_micros: None,
                        investment_cost_basis: None,
                        gold_movement: None,
                        gold_source_wallet_id: None,
                        web_receipt_empty: false,
                    });
                } else {
                    return Err("Saldo awal tidak boleh negatif.".into());
                }
            }
        } else {
            let id = self.editing.clone();
            let w = next
                .wallets
                .iter_mut()
                .find(|w| w.id == id)
                .ok_or("Dompet tidak ditemukan.")?;
            if w.investment_asset == Some(InvestmentAsset::Gold) {
                return Err("Dompet emas diubah melalui formulir investasi emas.".into());
            }
            w.name = name;
            w.kind = kind;
            w.color = color;
            w.goal = goal;
            w.opening_balance = opening;
        }
        self.commit(next)?;
        ui.set_form_kind("".into());
        ui.set_form_error("".into());
        Ok(())
    }

    /// Setor / tarik simpanan: transfer antara dompet biasa dan simpanan.
    fn open_transfer(
        &mut self,
        ui: &MainWindow,
        saving_id: &str,
        withdraw: bool,
    ) -> Result<(), String> {
        let saving = self
            .data
            .wallets
            .iter()
            .find(|w| w.id == saving_id)
            .ok_or("Simpanan tidak ditemukan.")?;
        let _ = saving;
        let other = self
            .data
            .wallets
            .iter()
            .find(|w| !w.archived && w.kind != WalletKind::Investment)
            .map(|w| w.id.clone())
            .ok_or("Tambahkan dompet rekening atau e-wallet terlebih dahulu.")?;
        let prefill = if withdraw {
            (2, saving_id.to_string(), other)
        } else {
            (2, other, saving_id.to_string())
        };
        self.open_entry(ui, None, Some((prefill.0, prefill.1, prefill.2)))
    }

    // ===================== Anggaran =====================

    fn open_budget(&mut self, ui: &MainWindow, id: Option<&str>) -> Result<(), String> {
        self.editing = id.unwrap_or("").to_string();
        let b = id.and_then(|id| self.data.budgets.iter().find(|b| b.id == id).cloned());
        let cats = self.categories_for(0);
        self.form_categories = cats.clone();
        let (title, cat, limit, period, start, end, repeat_monthly) = match &b {
            Some(b) => (
                b.title.clone().unwrap_or_default(),
                cats.iter().position(|c| *c == b.category).unwrap_or(0),
                group_digits(b.limit),
                if b.start_date.is_some() {
                    2
                } else if b.period.is_some() {
                    0
                } else {
                    1
                },
                b.start_date.clone().unwrap_or_default(),
                b.end_date.clone().unwrap_or_default(),
                b.repeat_monthly,
            ),
            None => (
                String::new(),
                0,
                String::new(),
                0,
                self.today.format("%Y-%m-01").to_string(),
                String::new(),
                false,
            ),
        };
        ui.set_f_budget_title(title.into());
        ui.set_f_budget_cat(cat as i32);
        ui.set_f_budget_limit(limit.into());
        ui.set_f_budget_period(period);
        ui.set_f_budget_repeat(repeat_monthly);
        ui.set_f_budget_start(start.into());
        ui.set_f_budget_end(end.into());
        ui.set_f_category_opts(strs(&cats));
        ui.set_form_error("".into());
        ui.set_form_title(
            if b.is_some() {
                "Ubah Anggaran"
            } else {
                "Anggaran"
            }
            .into(),
        );
        ui.set_form_kind("budget".into());
        Ok(())
    }

    fn save_budget(&mut self, ui: &MainWindow) -> Result<(), String> {
        let limit = parse_amount(&ui.get_f_budget_limit())?;
        if limit <= 0 {
            return Err("Batas anggaran harus lebih dari nol.".into());
        }
        let category = self
            .form_categories
            .get(ui.get_f_budget_cat() as usize)
            .cloned()
            .ok_or("Pilih kategori.")?;
        let title = ui.get_f_budget_title().trim().to_string();
        let title = if title.is_empty() {
            None
        } else {
            Some(title.chars().take(80).collect())
        };
        let period_idx = ui.get_f_budget_period();
        let (period, start_date, end_date) = match period_idx {
            0 => (Some(month_key(self.today)), None, None),
            1 => (None, None, None),
            2 => {
                let start = ui.get_f_budget_start().to_string();
                let end = ui.get_f_budget_end().to_string();
                let start_date =
                    parse_date(&start).ok_or("Tanggal mulai harus berformat YYYY-MM-DD.")?;
                let end_date =
                    parse_date(&end).ok_or("Tanggal akhir harus berformat YYYY-MM-DD.")?;
                if start_date > end_date {
                    return Err(
                        "Tanggal mulai harus lebih awal atau sama dengan tanggal akhir.".into(),
                    );
                }
                (None, Some(start), Some(end))
            }
            _ => {
                let start = ui.get_f_budget_start().to_string();
                parse_date(&start).ok_or("Tanggal mulai harus berformat YYYY-MM-DD.")?;
                (None, Some(start), None)
            }
        };
        let mut next = self.data.clone();
        let budget = Budget {
            id: if self.editing.is_empty() {
                new_id("budget")
            } else {
                self.editing.clone()
            },
            category,
            limit,
            title,
            period,
            start_date,
            end_date,
            repeat_monthly: period_idx == 3,
        };
        if next.budgets.iter().any(|existing| {
            existing.id != budget.id
                && existing.category == budget.category
                && finance::budget_ranges_overlap(existing, &budget)
        }) {
            return Err("Anggaran kategori ini sudah mencakup periode yang tumpang tindih.".into());
        }
        match next.budgets.iter_mut().find(|b| b.id == budget.id) {
            Some(slot) => *slot = budget,
            None => next.budgets.push(budget),
        }
        self.commit(next)?;
        ui.set_form_kind("".into());
        Ok(())
    }

    // ===================== Tagihan berulang =====================

    fn open_recurring(&mut self, ui: &MainWindow, id: Option<&str>) -> Result<(), String> {
        let wallets = self.active_wallet_ids();
        if wallets.is_empty() {
            return Err("Tambahkan dompet terlebih dahulu.".into());
        }
        self.form_wallets = wallets.clone();
        self.editing = id.unwrap_or("").to_string();
        let r = id.and_then(|id| self.data.recurring.iter().find(|r| r.id == id).cloned());
        let names: Vec<String> = wallets.iter().map(|w| self.wallet_name(w)).collect();
        let cats = self.categories_for(0);
        self.form_categories = cats.clone();
        match &r {
            Some(r) => {
                let kind = if r.kind == RecurringKind::Income {
                    1
                } else {
                    0
                };
                let cats_k = self.categories_for(kind);
                self.form_categories = cats_k.clone();
                ui.set_f_rec_title(r.title.clone().into());
                ui.set_f_rec_kind(kind);
                ui.set_f_rec_amount(group_digits(r.amount).into());
                ui.set_f_rec_wallet(
                    wallets.iter().position(|w| *w == r.wallet_id).unwrap_or(0) as i32
                );
                ui.set_f_rec_cat(cats_k.iter().position(|c| *c == r.category).unwrap_or(0) as i32);
                ui.set_f_rec_freq(match r.frequency {
                    Frequency::Weekly => 0,
                    Frequency::Monthly => 1,
                    Frequency::Yearly => 2,
                });
                ui.set_f_rec_next(r.next_date.clone().into());
                ui.set_f_category_opts(strs(&cats_k));
            }
            None => {
                ui.set_f_rec_title("".into());
                ui.set_f_rec_kind(0);
                ui.set_f_rec_amount("".into());
                ui.set_f_rec_wallet(0);
                ui.set_f_rec_cat(0);
                ui.set_f_rec_freq(1);
                ui.set_f_rec_next(self.today.format("%Y-%m-%d").to_string().into());
                ui.set_f_category_opts(strs(&cats));
            }
        }
        ui.set_f_wallet_opts(strs(&names));
        ui.set_form_error("".into());
        ui.set_form_title(
            if r.is_some() {
                "Ubah Jadwal Berulang"
            } else {
                "Jadwal Berulang"
            }
            .into(),
        );
        ui.set_form_kind("recurring".into());
        Ok(())
    }

    fn save_recurring(&mut self, ui: &MainWindow) -> Result<(), String> {
        let title = ui.get_f_rec_title().trim().to_string();
        if title.is_empty() {
            return Err("Nama jadwal wajib diisi.".into());
        }
        let amount = parse_amount(&ui.get_f_rec_amount())?;
        if amount <= 0 {
            return Err("Nominal harus lebih dari nol.".into());
        }
        let wallet_id = self
            .form_wallets
            .get(ui.get_f_rec_wallet() as usize)
            .cloned()
            .ok_or("Pilih dompet asal.")?;
        let category = self
            .form_categories
            .get(ui.get_f_rec_cat() as usize)
            .cloned()
            .ok_or("Pilih kategori.")?;
        let next_text = ui.get_f_rec_next().to_string();
        if parse_date(&next_text).is_none() {
            return Err("Jadwal berikutnya tidak valid. Gunakan YYYY-MM-DD.".into());
        }
        let frequency = match ui.get_f_rec_freq() {
            0 => Frequency::Weekly,
            2 => Frequency::Yearly,
            _ => Frequency::Monthly,
        };
        let kind = if ui.get_f_rec_kind() == 1 {
            RecurringKind::Income
        } else {
            RecurringKind::Expense
        };
        let mut next = self.data.clone();
        let existing_active = next
            .recurring
            .iter()
            .find(|r| r.id == self.editing)
            .map(|r| r.active)
            .unwrap_or(true);
        let anchor_day = next
            .recurring
            .iter()
            .find(|r| r.id == self.editing)
            .and_then(|r| r.anchor_day)
            .or_else(|| parse_date(&next_text).map(|d| d.day()));
        let rec = Recurring {
            id: if self.editing.is_empty() {
                new_id("rec")
            } else {
                self.editing.clone()
            },
            title: title.chars().take(100).collect(),
            kind,
            amount,
            wallet_id,
            category,
            frequency,
            next_date: next_text,
            anchor_day,
            active: existing_active,
        };
        match next.recurring.iter_mut().find(|r| r.id == rec.id) {
            Some(slot) => *slot = rec,
            None => next.recurring.push(rec),
        }
        self.commit(next)?;
        ui.set_form_kind("".into());
        Ok(())
    }

    /// "Catat sekarang": membuat satu transaksi dari jadwal yang jatuh tempo, lalu memajukan tanggalnya.
    fn record_due(&mut self, id: &str) -> Result<(), String> {
        let mut next = self.data.clone();
        finance::post_recurring(&mut next, id, new_id("entry"), self.today)?;
        self.commit(next)?;
        self.set_notice("Transaksi dari jadwal berulang sudah dicatat.");
        Ok(())
    }

    // ===================== Hapus dengan konfirmasi =====================

    fn ask_delete(
        &mut self,
        ui: &MainWindow,
        pending: Pending,
        message: &str,
    ) -> Result<(), String> {
        self.pending = Some(pending);
        ui.set_f_confirm_msg(message.into());
        ui.set_f_confirm_label("Hapus".into());
        ui.set_form_error("".into());
        ui.set_form_title("Konfirmasi".into());
        ui.set_form_kind("confirm".into());
        Ok(())
    }

    fn confirm_yes(&mut self) -> Result<(), String> {
        let Some(p) = self.pending.take() else {
            return Ok(());
        };
        let p = match p {
            Pending::Restore(restored, path) => {
                self.commit(*restored)?;
                self.set_notice(&format!("Data dipulihkan dari {}", path.display()));
                if let Some(ui) = self.ui.upgrade() {
                    ui.set_form_kind("".into());
                }
                return Ok(());
            }
            Pending::CloudRestore(restored, version) => {
                let backup_bytes = self.store.export_json()?;
                let base = std::path::Path::new(&self.db_path)
                    .parent()
                    .ok_or("Folder data akun tidak ditemukan.")?;
                std::fs::create_dir_all(base)
                    .map_err(|e| format!("Gagal membuat folder cadangan: {e}"))?;
                let backup = base.join(format!(
                    "backup-before-cloud-{}.json",
                    chrono::Local::now().format("%Y%m%d-%H%M%S")
                ));
                std::fs::write(&backup, backup_bytes)
                    .map_err(|e| format!("Gagal menulis cadangan lokal: {e}"))?;
                let mut incoming = *restored;
                incoming = crate::web_data::merge_local_metadata(incoming, &self.data);
                validate(&incoming)?;
                self.replace_local_data(incoming)?;
                self.sync_version = version.clone();
                self.store.set_sync_base(&version, self.rev)?;
                if self.sync_conflict_account_id == self.account_id {
                    self.sync_conflict_account_id.clear();
                }
                self.sync_dirty = false;
                self.set_notice(&format!(
                    "Versi cloud dimuat. Cadangan lokal: {}",
                    backup.display()
                ));
                if let Some(ui) = self.ui.upgrade() {
                    ui.set_form_kind("".into());
                }
                return Ok(());
            }
            other => other,
        };
        let mut next = self.data.clone();
        match p {
            Pending::Entry(id) => next.entries.retain(|e| e.id != id),
            Pending::Wallet(id) => {
                let used = next
                    .entries
                    .iter()
                    .any(|e| e.wallet_id == id || e.target_wallet_id.as_deref() == Some(&id))
                    || next.recurring.iter().any(|r| r.wallet_id == id);
                let gold_history = next.gold_movements.iter().any(|m| m.wallet_id == id);
                let gold_linked = next.gold_movements.iter().any(|m| {
                    m.funding_wallet_id.as_deref() == Some(id.as_str())
                        || m.destination_wallet_id.as_deref() == Some(id.as_str())
                });
                if gold_history {
                    return Err("Dompet emas memiliki riwayat mutasi. Arsipkan saja untuk mempertahankan ledger.".into());
                }
                if gold_linked {
                    return Err("Dompet ini masih tertaut pada riwayat emas.".into());
                }
                if used {
                    return Err("Dompet masih dipakai transaksi atau jadwal. Arsipkan saja bila ingin menyembunyikannya.".into());
                }
                next.wallets.retain(|w| w.id != id);
            }
            Pending::Budget(id) => next.budgets.retain(|b| b.id != id),
            Pending::Recurring(id) => next.recurring.retain(|r| r.id != id),
            Pending::Restore(_, _) => unreachable!("restore handled before cloning current data"),
            Pending::CloudRestore(_, _) => {
                unreachable!("cloud restore handled before cloning current data")
            }
        }
        self.commit(next)?;
        if let Some(ui) = self.ui.upgrade() {
            ui.set_form_kind("".into());
        }
        Ok(())
    }

    // ===================== Laporan & ekspor =====================

    fn report_range(&self, ui: &MainWindow) -> Result<(NaiveDate, NaiveDate), String> {
        let start =
            parse_date(&ui.get_rep_start()).ok_or("Tanggal mulai harus berformat YYYY-MM-DD.")?;
        let end =
            parse_date(&ui.get_rep_end()).ok_or("Tanggal akhir harus berformat YYYY-MM-DD.")?;
        if start > end {
            return Err("Tanggal mulai harus lebih awal atau sama dengan tanggal akhir.".into());
        }
        Ok((start, end))
    }

    fn report_data(&self, ui: &MainWindow) -> Result<FinanceData, String> {
        let (start, end) = self.report_range(ui)?;
        Ok(FinanceData {
            wallets: self.data.wallets.clone(),
            entries: self
                .data
                .entries
                .iter()
                .filter(|e| parse_date(&e.date).is_some_and(|d| d >= start && d <= end))
                .cloned()
                .collect(),
            name: self.data.name.clone(),
            ..FinanceData::default()
        })
    }

    fn export_bytes_to(
        &self,
        path: &std::path::Path,
        bytes: &[u8],
        expected_extension: &str,
    ) -> Result<PathBuf, String> {
        if path
            .extension()
            .and_then(|extension| extension.to_str())
            .is_none_or(|extension| !extension.eq_ignore_ascii_case(expected_extension))
        {
            return Err(format!(
                "Pilih nama berkas dengan ekstensi .{expected_extension}."
            ));
        }
        use std::io::Write;
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(path)
            .map_err(|e| {
                format!("Gagal membuat berkas baru (file yang sudah ada tidak ditimpa): {e}")
            })?;
        file.write_all(bytes)
            .map_err(|e| format!("Gagal menulis berkas: {e}"))?;
        Ok(path.to_path_buf())
    }

    // ===================== Pengisian model =====================

    fn refresh(&mut self, ui: &MainWindow) {
        let view = build_dashboard(&self.data, self.today);
        apply_dashboard(ui, view);
        match ui.get_page().as_str() {
            "transactions" => self.refresh_transactions(ui),
            "wallets" => self.refresh_wallets(ui),
            "budgets" => self.refresh_budgets(ui),
            "investments" => self.refresh_investments(ui),
            "recurring" => self.refresh_recurring(ui),
            "reports" => self.refresh_reports(ui),
            "settings" => self.refresh_settings(ui),
            _ => {}
        }
    }

    fn refresh_account_models(&mut self, ui: &MainWindow) {
        self.refresh_transactions(ui);
        self.refresh_wallets(ui);
        self.refresh_budgets(ui);
        self.refresh_investments(ui);
        self.refresh_recurring(ui);
        self.refresh_reports(ui);
        self.refresh_settings(ui);
    }

    /// Semua dompet (termasuk diarsipkan) dalam urutan data: dipakai filter transaksi.
    fn filter_wallet_ids(&self) -> Vec<String> {
        self.data.wallets.iter().map(|w| w.id.clone()).collect()
    }

    fn filtered_transaction_entries(&self, ui: &MainWindow) -> Vec<Entry> {
        let wallet_ids = self.filter_wallet_ids();
        let mut categories: Vec<&str> = self
            .data
            .entries
            .iter()
            .map(|entry| entry.category.as_str())
            .collect();
        categories.sort_unstable();
        categories.dedup();
        let search = ui.get_tx_search().to_lowercase();
        let wallet_index = ui.get_tx_wallet_idx();
        let type_index = ui.get_tx_type_idx();
        let category_index = ui.get_tx_cat_idx();
        let from = parse_date(&ui.get_tx_from());
        let to = parse_date(&ui.get_tx_to());
        let mut items: Vec<(usize, &Entry)> = self.data.entries.iter().enumerate().collect();
        items.sort_by(|a, b| b.1.date.cmp(&a.1.date).then(b.0.cmp(&a.0)));
        items
            .into_iter()
            .map(|(_, entry)| entry)
            .filter(|entry| {
                if wallet_index > 0
                    && wallet_ids.get(wallet_index as usize - 1).is_none_or(|id| {
                        *id != entry.wallet_id
                            && entry.target_wallet_id.as_deref() != Some(id.as_str())
                    })
                {
                    return false;
                }
                let wanted_kind = match type_index {
                    1 => Some(EntryKind::Income),
                    2 => Some(EntryKind::Expense),
                    3 => Some(EntryKind::Transfer),
                    _ => None,
                };
                if wanted_kind.is_some_and(|kind| kind != entry.kind) {
                    return false;
                }
                if category_index > 0
                    && categories.get(category_index as usize - 1).copied()
                        != Some(entry.category.as_str())
                {
                    return false;
                }
                if from.is_some_and(|start| parse_date(&entry.date).is_none_or(|date| date < start))
                {
                    return false;
                }
                if to.is_some_and(|end| parse_date(&entry.date).is_none_or(|date| date > end)) {
                    return false;
                }
                if search.is_empty() {
                    return true;
                }
                let hay = format!(
                    "{} {} {} {} {}",
                    entry.title.to_lowercase(),
                    entry.category.to_lowercase(),
                    entry.note.clone().unwrap_or_default().to_lowercase(),
                    self.wallet_name(&entry.wallet_id).to_lowercase(),
                    entry.amount
                );
                hay.contains(&search) || group_digits(entry.amount).contains(&search)
            })
            .cloned()
            .collect()
    }

    fn refresh_transactions(&mut self, ui: &MainWindow) {
        let wallet_ids = self.filter_wallet_ids();
        let mut wallet_opts = vec!["Semua dompet".to_string()];
        wallet_opts.extend(wallet_ids.iter().map(|id| self.wallet_name(id)));
        let mut cats: Vec<String> = Vec::new();
        for e in &self.data.entries {
            if !cats.contains(&e.category) {
                cats.push(e.category.clone());
            }
        }
        cats.sort();
        let mut cat_opts = vec!["Semua kategori".to_string()];
        cat_opts.extend(cats.iter().cloned());
        ui.set_tx_wallet_opts(strs(&wallet_opts));
        ui.set_tx_category_opts(strs(&cat_opts));
        if ui.get_tx_wallet_idx() as usize >= wallet_opts.len() {
            ui.set_tx_wallet_idx(0);
        }
        if ui.get_tx_cat_idx() as usize >= cat_opts.len() {
            ui.set_tx_cat_idx(0);
        }

        let filtered = self.filtered_transaction_entries(ui);
        let total = filtered.len();
        let pages = total.div_ceil(PAGE_SIZE).max(1);
        if self.tx_page >= pages {
            self.tx_page = pages - 1;
        }
        let start = self.tx_page * PAGE_SIZE;
        let shown: Vec<RowData> = filtered
            .iter()
            .skip(start)
            .take(PAGE_SIZE)
            .map(|e| {
                let mut r = row(&e.id);
                r.title = if e.title.trim().is_empty() {
                    "Transaksi".into()
                } else {
                    e.title.clone().into()
                };
                r.sub = match (&e.kind, &e.note) {
                    (_, Some(n)) if !n.is_empty() => n.clone().into(),
                    (EntryKind::Transfer, _) => format!(
                        "Ke {}",
                        e.target_wallet_id
                            .as_deref()
                            .map(|t| self.wallet_name(t))
                            .unwrap_or_default()
                    )
                    .into(),
                    (k, _) => kind_label(*k).into(),
                };
                r.date = date_label(&e.date).into();
                r.category = e.category.clone().into();
                r.swatch = cat_color(&e.category);
                r.wallet = self.wallet_name(&e.wallet_id).into();
                r.amount = signed(e.kind, e.amount).into();
                r.tone = kind_tone(e.kind).into();
                r.has_receipt = e.receipt.is_some();
                r
            })
            .collect();
        let from_n = if total == 0 { 0 } else { start + 1 };
        let to_n = (start + PAGE_SIZE).min(total);
        ui.set_tx_found(format!("{total} transaksi ditemukan").into());
        ui.set_tx_showing(format!("Menampilkan {from_n}–{to_n} dari {total} transaksi").into());
        ui.set_tx_page_text(format!("{} / {}", self.tx_page + 1, pages).into());
        ui.set_tx_can_prev(self.tx_page > 0);
        ui.set_tx_can_next(self.tx_page + 1 < pages);
        ui.set_tx_rows(model(shown));
    }

    fn refresh_wallets(&self, ui: &MainWindow) {
        let mut active = Vec::new();
        let mut archived = Vec::new();
        let mut total = 0i64;
        let mut n_active = 0;
        for w in &self.data.wallets {
            let is_gold = w.investment_asset == Some(InvestmentAsset::Gold);
            let bal = if is_gold {
                finance::gold_wallet_value(&self.data, &w.id)
            } else {
                finance::wallet_balance(&self.data, &w.id)
            };
            let mut r = row(&w.id);
            r.title = w.name.clone().into();
            r.status = if is_gold {
                "Emas · quote manual"
            } else {
                wkind_label(w.kind)
            }
            .into();
            r.amount = finance::format_rupiah(bal).into();
            r.swatch = hex_color(&w.color);
            r.active = !w.archived;
            if w.archived {
                archived.push(r);
            } else {
                total += bal;
                n_active += 1;
                active.push(r);
            }
        }
        ui.set_wallet_rows(model(active));
        ui.set_wallet_archived(model(archived));
        ui.set_wallet_total(finance::format_rupiah(total).into());
        ui.set_wallet_total_caption(format!("Dari {n_active} dompet aktif").into());
    }

    fn refresh_budgets(&self, ui: &MainWindow) {
        let month = month_key(self.today);
        let (mut limit_sum, mut spent_sum, mut over_count) = (0i64, 0i64, 0usize);
        let mut rows = Vec::new();
        for b in &self.data.budgets {
            let (spent, pct, status) = finance::budget_usage(&self.data, b);
            limit_sum = limit_sum.saturating_add(b.limit);
            spent_sum = spent_sum.saturating_add(spent);
            if status != BudgetStatus::Ok {
                over_count += 1;
            }
            let (label, tone) = match status {
                BudgetStatus::Ok => ("Terkendali", "green"),
                BudgetStatus::Warning => ("Mendekati batas", "amber"),
                BudgetStatus::Over => ("Melebihi batas", "rose"),
            };
            let mut r = row(&b.id);
            r.title = b
                .title
                .clone()
                .filter(|t| !t.trim().is_empty())
                .unwrap_or_else(|| b.category.clone())
                .into();
            r.category = if b.title.as_deref().is_some_and(|t| !t.trim().is_empty()) {
                b.category.clone().into()
            } else {
                SharedString::default()
            };
            r.sub = format!("{pct}% digunakan").into();
            r.date = match &b.period {
                Some(p) => format!("Periode {}", month_long(p)).into(),
                None if b.start_date.is_some() => format!(
                    "{} – {}",
                    b.start_date.as_deref().unwrap_or(""),
                    b.end_date.as_deref().unwrap_or("")
                )
                .into(),
                None => "Seluruh waktu".into(),
            };
            r.amount = finance::format_rupiah(spent).into();
            r.wallet = format!("/ {}", finance::format_rupiah(b.limit)).into();
            r.ratio = if b.limit > 0 {
                spent as f32 / b.limit as f32
            } else {
                0.0
            };
            r.status = label.into();
            r.status_tone = tone.into();
            r.swatch = cat_color(&b.category);
            rows.push(r);
        }
        ui.set_budget_rows(model(rows));
        ui.set_bud_limit(finance::format_rupiah(limit_sum).into());
        ui.set_bud_spent(finance::format_rupiah(spent_sum).into());
        let left = (i128::from(limit_sum) - i128::from(spent_sum))
            .clamp(i128::from(i64::MIN), i128::from(i64::MAX)) as i64;
        ui.set_bud_left(finance::format_rupiah(left).into());
        ui.set_bud_left_ok(left >= 0);
        ui.set_bud_ratio(if limit_sum > 0 {
            (spent_sum as f32 / limit_sum as f32).min(1.0)
        } else {
            0.0
        });
        ui.set_bud_caption(if self.data.budgets.is_empty() {
            "Belum ada anggaran.".into()
        } else {
            format!(
                "{over_count} dari {} anggaran perlu perhatian (≥80%).",
                self.data.budgets.len()
            )
            .into()
        });
        ui.set_bud_description(
            format!(
                "Tampilan {}. Pengeluaran dihitung dari transaksi per kategori.",
                month_long(&month)
            )
            .into(),
        );
    }

    fn refresh_investments(&self, ui: &MainWindow) {
        let savings: Vec<&Wallet> = self
            .data
            .wallets
            .iter()
            .filter(|w| {
                !w.archived
                    && w.kind == WalletKind::Investment
                    && w.investment_asset != Some(InvestmentAsset::Gold)
            })
            .collect();
        let total: i64 = savings
            .iter()
            .map(|w| finance::wallet_balance(&self.data, &w.id))
            .fold(0i64, i64::saturating_add);
        let rows: Vec<RowData> = savings
            .iter()
            .map(|w| {
                let bal = finance::wallet_balance(&self.data, &w.id);
                let mut r = row(&w.id);
                r.title = w.name.clone().into();
                r.sub = "Simpanan rupiah".into();
                r.amount = finance::format_rupiah(bal).into();
                r.swatch = hex_color(&w.color);
                match w.goal {
                    Some(g) if g > 0 => {
                        r.has_goal = true;
                        r.ratio = bal as f32 / g as f32;
                        r.status = format!(
                            "Terpakai {} dari {}",
                            finance::format_rupiah(bal),
                            finance::format_rupiah(g)
                        )
                        .into();
                    }
                    _ => {}
                }
                r
            })
            .collect();
        let ids: Vec<&str> = savings.iter().map(|w| w.id.as_str()).collect();
        let mut hist: Vec<(usize, &Entry)> = self
            .data
            .entries
            .iter()
            .enumerate()
            .filter(|(_, e)| {
                ids.contains(&e.wallet_id.as_str())
                    || e.target_wallet_id
                        .as_deref()
                        .is_some_and(|t| ids.contains(&t))
            })
            .collect();
        hist.sort_by(|a, b| b.1.date.cmp(&a.1.date).then(b.0.cmp(&a.0)));
        let history: Vec<RowData> = hist
            .iter()
            .take(8)
            .map(|(_, e)| {
                let mut r = row(&e.id);
                r.title = if e.title.trim().is_empty() {
                    "Transaksi".into()
                } else {
                    e.title.clone().into()
                };
                r.sub = format!(
                    "{} · {}",
                    date_label(&e.date),
                    self.wallet_name(&e.wallet_id)
                )
                .into();
                r.amount = signed(e.kind, e.amount).into();
                r.tone = kind_tone(e.kind).into();
                r
            })
            .collect();
        let gold_wallets: Vec<&Wallet> = self
            .data
            .wallets
            .iter()
            .filter(|w| !w.archived && w.investment_asset == Some(InvestmentAsset::Gold))
            .collect();
        let gold_rows: Vec<RowData> = gold_wallets
            .iter()
            .map(|g| {
                let micros = finance::gold_wallet_micrograms(&self.data, &g.id);
                let value = finance::gold_wallet_value(&self.data, &g.id);
                let lots = finance::gold_fifo_lots(&self.data, &g.id);
                let fifo = if lots.is_empty() {
                    "FIFO: kosong".to_string()
                } else {
                    format!(
                        "FIFO: {}",
                        lots.iter()
                            .take(4)
                            .map(|(source, amount, _)| {
                                let label = self
                                    .data
                                    .wallets
                                    .iter()
                                    .find(|wallet| wallet.id == *source)
                                    .map(|wallet| wallet.name.clone())
                                    .unwrap_or_else(|| source.clone());
                                format!("{} {} g", label, format_grams_micros(*amount))
                            })
                            .collect::<Vec<_>>()
                            .join(" · ")
                    )
                };
                let mut r = row(&g.id);
                r.title = g.name.clone().into();
                r.sub = format!(
                    "{} g · Quote {} / g",
                    format_grams_micros(micros),
                    finance::format_rupiah(g.gold_quote_per_gram.unwrap_or(0))
                )
                .into();
                r.category = lots
                    .iter()
                    .map(|(source, amount, cost)| {
                        let label = self
                            .data
                            .wallets
                            .iter()
                            .find(|wallet| wallet.id == *source)
                            .map(|wallet| wallet.name.clone())
                            .unwrap_or_else(|| source.clone());
                        let basis = cost
                            .map(|value| format!(" · modal {} / g", finance::format_rupiah(value)))
                            .unwrap_or_default();
                        format!("{label}: {} g{basis}", format_grams_micros(*amount))
                    })
                    .collect::<Vec<_>>()
                    .join("; ")
                    .into();
                if r.category.is_empty() {
                    r.category = fifo.into();
                }
                r.amount = finance::format_rupiah(value).into();
                if let Some(goal) = g.goal.filter(|goal| *goal > 0) {
                    r.has_goal = true;
                    r.ratio = (value as f64 / goal as f64).clamp(0.0, 1.0) as f32;
                    r.status = format!(
                        "{} / {}",
                        finance::format_rupiah(value),
                        finance::format_rupiah(goal)
                    )
                    .into();
                    r.status_tone = if value >= goal {
                        "green".into()
                    } else {
                        "muted".into()
                    };
                }
                r.swatch = hex_color(&g.color);
                r
            })
            .collect();
        ui.set_inv_rows(model(rows));
        ui.set_inv_history(model(history));
        ui.set_inv_gold_rows(model(gold_rows));
        let mut movements: Vec<(usize, &GoldMovement)> =
            self.data.gold_movements.iter().enumerate().collect();
        movements.sort_by(|(ia, a), (ib, b)| b.date.cmp(&a.date).then(ib.cmp(ia)));
        let gold_history: Vec<RowData> = movements
            .into_iter()
            .take(200)
            .map(|(_, movement)| {
                let mut r = row(&movement.id);
                let wallet = self.wallet_name(&movement.wallet_id);
                r.title = if movement.kind == GoldMovementKind::Deposit {
                    "Deposit"
                } else {
                    "Withdrawal"
                }
                .into();
                r.date = movement.date.clone().into();
                let related = movement
                    .funding_wallet_id
                    .as_deref()
                    .or(movement.destination_wallet_id.as_deref())
                    .map(|id| self.wallet_name(id));
                r.sub = format!(
                    "{wallet}{}",
                    related
                        .map(|name| format!(" · tautan {name}"))
                        .unwrap_or_default()
                )
                .into();
                let signed_grams = format_grams_micros(movement.micrograms);
                r.amount = format!(
                    "{}{} g",
                    if movement.kind == GoldMovementKind::Deposit {
                        "+"
                    } else {
                        "−"
                    },
                    signed_grams
                )
                .into();
                r.tone = if movement.kind == GoldMovementKind::Deposit {
                    "income"
                } else {
                    "expense"
                }
                .into();
                r.status = format!(
                    "Sisa FIFO {} g",
                    format_grams_micros(
                        finance::gold_balance_after_movement(&self.data, &movement.id).unwrap_or(0)
                    )
                )
                .into();
                r.status_tone = "muted".into();
                r
            })
            .collect();
        ui.set_inv_gold_history(model(gold_history));
        let gold_total = gold_wallets
            .iter()
            .map(|g| finance::gold_wallet_value(&self.data, &g.id))
            .fold(0i64, i64::saturating_add);
        ui.set_inv_total(finance::format_rupiah(total.saturating_add(gold_total)).into());
        ui.set_inv_caption(
            format!(
                "{} simpanan rupiah · {} dompet emas (quote manual).",
                savings.len(),
                gold_wallets.len()
            )
            .into(),
        );
    }

    fn refresh_recurring(&mut self, ui: &MainWindow) {
        let filter = ui.get_rec_filter_idx();
        let mut all: Vec<&Recurring> = self.data.recurring.iter().collect();
        all.sort_by(|a, b| a.next_date.cmp(&b.next_date));
        let active: Vec<&Recurring> = all.iter().copied().filter(|r| r.active).collect();
        let sum = |k: RecurringKind| {
            active
                .iter()
                .filter(|r| r.kind == k)
                .map(|r| r.amount)
                .sum::<i64>()
        };
        let rutin = sum(RecurringKind::Expense);
        let masuk = sum(RecurringKind::Income);
        ui.set_rec_rutin(finance::format_rupiah(rutin).into());
        ui.set_rec_rutin_sub("Per siklus jadwal aktif".into());
        ui.set_rec_masuk(finance::format_rupiah(masuk).into());
        ui.set_rec_masuk_sub("Per siklus jadwal aktif".into());
        match active.first() {
            Some(r) => {
                ui.set_rec_next(date_label(&r.next_date).into());
                ui.set_rec_next_sub(r.title.clone().into());
            }
            None => {
                ui.set_rec_next("—".into());
                ui.set_rec_next_sub("Belum ada jadwal aktif".into());
            }
        }
        ui.set_rec_list_sub(format!("{} jadwal tersimpan", self.data.recurring.len()).into());

        let shown_all: Vec<&Recurring> = all
            .into_iter()
            .filter(|r| match filter {
                1 => r.kind == RecurringKind::Expense,
                2 => r.kind == RecurringKind::Income,
                _ => true,
            })
            .collect();
        let total = shown_all.len();
        let pages = total.div_ceil(PAGE_SIZE).max(1);
        if self.rec_page >= pages {
            self.rec_page = pages - 1;
        }
        let start = self.rec_page * PAGE_SIZE;
        let rows: Vec<RowData> = shown_all
            .iter()
            .skip(start)
            .take(PAGE_SIZE)
            .map(|r| {
                let due = parse_date(&r.next_date).is_some_and(|d| d <= self.today);
                let freq = match r.frequency {
                    Frequency::Weekly => "Mingguan",
                    Frequency::Monthly => "Bulanan",
                    Frequency::Yearly => "Tahunan",
                };
                let mut row_ = row(&r.id);
                row_.title = r.title.clone().into();
                row_.sub = format!(
                    "{freq} · {} · Berikutnya {}",
                    self.wallet_name(&r.wallet_id),
                    date_label(&r.next_date)
                )
                .into();
                let income = r.kind == RecurringKind::Income;
                row_.amount = format!(
                    "{}{}",
                    if income { "+" } else { "-" },
                    finance::format_rupiah(r.amount)
                )
                .into();
                row_.tone = if income { "income" } else { "expense" }.into();
                row_.active = r.active;
                if r.active && due {
                    row_.status = "Jatuh tempo".into();
                    row_.status_tone = "rose".into();
                }
                row_
            })
            .collect();
        let from_n = if total == 0 { 0 } else { start + 1 };
        let to_n = (start + PAGE_SIZE).min(total);
        ui.set_rec_showing(format!("Menampilkan {from_n}–{to_n} dari {total} jadwal").into());
        ui.set_rec_page_text(format!("{} / {}", self.rec_page + 1, pages).into());
        ui.set_rec_can_prev(self.rec_page > 0);
        ui.set_rec_can_next(self.rec_page + 1 < pages);
        ui.set_rec_rows(model(rows));
    }

    fn refresh_reports(&self, ui: &MainWindow) {
        let start_t = ui.get_rep_start().to_string();
        let end_t = ui.get_rep_end().to_string();
        let (Some(start), Some(end)) = (parse_date(&start_t), parse_date(&end_t)) else {
            ui.set_rep_error("Format tanggal harus YYYY-MM-DD.".into());
            ui.set_rep_valid(false);
            return;
        };
        if start > end {
            ui.set_rep_error(
                "Tanggal mulai harus lebih awal atau sama dengan tanggal akhir.".into(),
            );
            ui.set_rep_valid(false);
            return;
        }
        ui.set_rep_error("".into());
        ui.set_rep_valid(true);
        let days = (end - start).num_days() + 1;
        let in_period = |d: NaiveDate, a: NaiveDate, b: NaiveDate| d >= a && d <= b;
        let entries: Vec<(&Entry, NaiveDate)> = self
            .data
            .entries
            .iter()
            .filter_map(|e| parse_date(&e.date).map(|d| (e, d)))
            .collect();
        let cur: Vec<&(&Entry, NaiveDate)> = entries
            .iter()
            .filter(|(_, d)| in_period(*d, start, end))
            .collect();
        let income: i64 = cur
            .iter()
            .filter(|(e, _)| e.kind == EntryKind::Income)
            .map(|(e, _)| e.amount)
            .sum();
        let expense: i64 = cur
            .iter()
            .filter(|(e, _)| e.kind == EntryKind::Expense)
            .map(|(e, _)| e.amount)
            .sum();
        let months = (days as f64 / 30.44).max(1.0);
        ui.set_rep_avg_in(finance::format_rupiah((income as f64 / months).round() as i64).into());
        ui.set_rep_avg_out(finance::format_rupiah((expense as f64 / months).round() as i64).into());
        ui.set_rep_rate(if income > 0 {
            format!("{:.0}%", (income - expense) as f64 / income as f64 * 100.0).into()
        } else {
            "—".into()
        });
        ui.set_rep_caption(
            format!(
                "Periode laporan: {} – {} · {} hari · {} transaksi",
                date_label(&start_t),
                date_label(&end_t),
                days,
                cur.len()
            )
            .into(),
        );

        // Grafik arus kas: harian (≤31 hari), mingguan (≤120), atau bulanan.
        let (bucket_days, buckets, labels): (i64, usize, Vec<String>) = if days <= 31 {
            let labels = (0..days)
                .map(|i| {
                    let d = start + chrono::Days::new(i as u64);
                    format!(
                        "{} {}",
                        d.day(),
                        month_label(&d.format("%Y-%m").to_string())
                    )
                })
                .collect();
            (1, days as usize, labels)
        } else if days <= 120 {
            let n = (days as usize).div_ceil(7);
            let labels = (0..n)
                .map(|i| {
                    let d = start + chrono::Days::new(i as u64 * 7);
                    format!(
                        "{} {}",
                        d.day(),
                        month_label(&d.format("%Y-%m").to_string())
                    )
                })
                .collect();
            (7, n, labels)
        } else {
            let n = ((end.year() - start.year()) * 12 + end.month() as i32 - start.month() as i32
                + 1) as usize;
            let labels = (0..n)
                .map(|i| {
                    let d = shift_months(start, i as i32);
                    month_label(&d.format("%Y-%m").to_string())
                })
                .collect();
            (0, n, labels)
        };
        let mut inc = vec![0i64; buckets];
        let mut exp = vec![0i64; buckets];
        for (e, d) in &cur {
            let idx = if bucket_days == 0 {
                ((d.year() - start.year()) * 12 + d.month() as i32 - start.month() as i32) as usize
            } else {
                ((*d - start).num_days() / bucket_days) as usize
            };
            if idx >= buckets {
                continue;
            }
            match e.kind {
                EntryKind::Income => inc[idx] += e.amount,
                EntryKind::Expense => exp[idx] += e.amount,
                EntryKind::Transfer => {}
            }
        }
        let peak = inc.iter().chain(exp.iter()).copied().max().unwrap_or(0);
        let axis = axis_max(peak);
        let path = |vals: &[i64]| -> String {
            let n = vals.len();
            let mut s = String::new();
            for (i, v) in vals.iter().enumerate() {
                let x = if n <= 1 {
                    0.0
                } else {
                    i as f64 / (n - 1) as f64 * 1000.0
                };
                let y = 1000.0 - (*v as f64 / axis) * 1000.0;
                s.push_str(&format!(
                    "{} {x:.1} {y:.1} ",
                    if i == 0 { "M" } else { "L" }
                ));
            }
            s.trim_end().to_string()
        };
        let line_inc = path(&inc);
        let fill_inc = {
            let n = inc.len();
            let mut f = String::new();
            if n > 0 {
                f.push_str("M 0.0 1000.0 ");
                for (i, v) in inc.iter().enumerate() {
                    let x = if n <= 1 {
                        0.0
                    } else {
                        i as f64 / (n - 1) as f64 * 1000.0
                    };
                    let y = 1000.0 - (*v as f64 / axis) * 1000.0;
                    f.push_str(&format!("L {x:.1} {y:.1} "));
                }
                let last = if n <= 1 { 0.0 } else { 1000.0 };
                f.push_str(&format!("L {last:.1} 1000.0 Z"));
            }
            f
        };
        ui.set_rep_income_line(line_inc.into());
        ui.set_rep_income_fill(fill_inc.into());
        ui.set_rep_expense_line(path(&exp).into());
        let step = buckets.div_ceil(7).max(1);
        let x_labels: Vec<slint::SharedString> = labels
            .iter()
            .enumerate()
            .map(|(i, l)| {
                if i % step == 0 {
                    l.clone().into()
                } else {
                    "".into()
                }
            })
            .collect();
        ui.set_rep_x(model(x_labels));
        ui.set_rep_y(model(
            (0..5)
                .map(|k| format_axis(axis * (4 - k) as f64 / 4.0).into())
                .collect(),
        ));
        ui.set_rep_chart_sub(
            format!(
                "{} · {}",
                if bucket_days == 1 {
                    "Rincian harian"
                } else if bucket_days == 7 {
                    "Ringkasan mingguan"
                } else {
                    "Ringkasan bulanan"
                },
                date_label(&start_t)
            )
            .into(),
        );

        // Perbandingan kategori dengan periode sebelumnya (durasi sama).
        let prev_end = start - chrono::Days::new(1);
        let prev_start = prev_end - chrono::Days::new((days - 1) as u64);
        let mut now_map: BTreeMap<String, i64> = BTreeMap::new();
        let mut prev_map: BTreeMap<String, i64> = BTreeMap::new();
        let mut prev_total = 0i64;
        for (e, d) in &entries {
            if e.kind != EntryKind::Expense {
                continue;
            }
            if in_period(*d, start, end) {
                *now_map.entry(e.category.clone()).or_default() += e.amount;
            } else if in_period(*d, prev_start, prev_end) {
                *prev_map.entry(e.category.clone()).or_default() += e.amount;
                prev_total += e.amount;
            }
        }
        let mut names: Vec<String> = now_map.keys().chain(prev_map.keys()).cloned().collect();
        names.sort();
        names.dedup();
        names.sort_by_key(|n| std::cmp::Reverse(now_map.get(n).copied().unwrap_or(0)));
        let max_cat = names
            .iter()
            .map(|n| {
                now_map
                    .get(n)
                    .copied()
                    .unwrap_or(0)
                    .max(prev_map.get(n).copied().unwrap_or(0))
            })
            .max()
            .unwrap_or(0)
            .max(1) as f32;
        let cats: Vec<CatCmp> = names
            .iter()
            .take(8)
            .map(|n| {
                let now = now_map.get(n).copied().unwrap_or(0);
                let prev = prev_map.get(n).copied().unwrap_or(0);
                CatCmp {
                    name: n.clone().into(),
                    now: finance::format_rupiah(now).into(),
                    prev_note: format!("Periode sebelumnya: {}", finance::format_rupiah(prev))
                        .into(),
                    now_ratio: now as f32 / max_cat,
                    prev_ratio: prev as f32 / max_cat,
                    swatch: cat_color(n),
                }
            })
            .collect();
        ui.set_rep_cats(model(cats));
        ui.set_rep_prev_total(finance::format_rupiah(prev_total).into());

        let mut top: Vec<&(&Entry, NaiveDate)> = cur
            .iter()
            .copied()
            .filter(|(e, _)| e.kind == EntryKind::Expense)
            .collect();
        top.sort_by(|a, b| b.0.amount.cmp(&a.0.amount).then(a.1.cmp(&b.1)));
        let top_rows: Vec<RowData> = top
            .iter()
            .take(5)
            .map(|(e, _)| {
                let mut r = row(&e.id);
                r.title = if e.title.trim().is_empty() {
                    "Transaksi".into()
                } else {
                    e.title.clone().into()
                };
                r.sub = format!("{} · {}", e.category, date_label(&e.date)).into();
                r.amount = finance::format_rupiah(e.amount).into();
                r
            })
            .collect();
        ui.set_rep_top(model(top_rows));
    }

    fn refresh_settings(&self, ui: &MainWindow) {
        ui.set_set_name(self.data.name.clone().into());
        ui.set_set_db(self.db_path.clone().into());
        ui.set_set_categories(strs(&self.data.categories));
        let note = "Cadangkan data sebelum pindah perangkat. Ekspor CSV untuk membuka data di aplikasi lain.";
        ui.set_set_data_note(note.into());
    }
}

#[cfg(test)]
mod sync_error_tests {
    use super::sync_error_message;
    use std::time::Duration;

    #[test]
    fn retries_only_transient_sync_failures_and_honors_retry_after() {
        assert_eq!(
            sync_error_message("__retry_after=125__ rate_limited"),
            ("rate_limited", Some(Duration::from_secs(125)))
        );
        assert_eq!(
            sync_error_message("__retry_after=99999__ unavailable"),
            ("unavailable", Some(Duration::from_secs(3600)))
        );
        assert_eq!(
            sync_error_message("unauthenticated"),
            ("unauthenticated", None)
        );
        assert_eq!(sync_error_message("invalid_data"), ("invalid_data", None));
        assert_eq!(
            sync_error_message("Konflik sinkronisasi: stale version"),
            ("Konflik sinkronisasi: stale version", None)
        );
    }
}
