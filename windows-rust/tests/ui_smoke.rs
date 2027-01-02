use fintrack::controller;
use fintrack::storage::Store;
use fintrack::{MainWindow, Theme};
use slint::platform::{Key, WindowEvent};
use slint::{ComponentHandle, Model};
#[cfg(target_os = "linux")]
use std::fs;
#[cfg(target_os = "linux")]
use std::path::{Path, PathBuf};

#[cfg(target_os = "linux")]
struct FakeZenity {
    root: PathBuf,
    original_path: std::ffi::OsString,
    response_file: PathBuf,
    status_file: PathBuf,
}

#[cfg(target_os = "linux")]
impl FakeZenity {
    fn new() -> Self {
        use std::os::unix::fs::PermissionsExt;

        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("system clock after epoch")
            .as_nanos();
        let root =
            std::env::temp_dir().join(format!("fintrack-v2-ui-{}-{nonce}", std::process::id()));
        fs::create_dir(&root).expect("create unique isolated picker fixture");
        let bin = root.join("bin");
        fs::create_dir_all(&bin).expect("create isolated picker bin");
        let script = bin.join("zenity");
        fs::write(
            &script,
            "#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"$PICKER_LOG\"\ncat \"$PICKER_RESPONSE\"\ncode=$(cat \"$PICKER_STATUS\")\nexit \"$code\"\n",
        )
        .expect("write fake zenity");
        let mut permissions = fs::metadata(&script)
            .expect("stat fake zenity")
            .permissions();
        permissions.set_mode(0o755);
        fs::set_permissions(&script, permissions).expect("make fake zenity executable");

        let original_path = std::env::var_os("PATH").unwrap_or_default();
        let mut path_entries = vec![bin];
        path_entries.extend(std::env::split_paths(&original_path));
        std::env::set_var(
            "PATH",
            std::env::join_paths(path_entries).expect("assemble PATH"),
        );

        let response_file = root.join("response.txt");
        let status_file = root.join("status.txt");
        let log_file = root.join("picker.log");
        fs::write(&response_file, "").expect("create picker response file");
        fs::write(&status_file, "1\n").expect("create picker status file");
        std::env::set_var("PICKER_RESPONSE", &response_file);
        std::env::set_var("PICKER_STATUS", &status_file);
        std::env::set_var("PICKER_LOG", log_file);

        Self {
            root,
            original_path,
            response_file,
            status_file,
        }
    }

    fn choose(&self, path: &Path) {
        fs::write(&self.response_file, format!("{}\n", path.display()))
            .expect("write picker result path");
        fs::write(&self.status_file, "0\n").expect("set picker success");
    }

    fn cancel(&self) {
        fs::write(&self.response_file, "").expect("clear picker result");
        fs::write(&self.status_file, "1\n").expect("set picker cancel");
    }

    fn log(&self) -> String {
        fs::read_to_string(self.root.join("picker.log")).unwrap_or_default()
    }
}

#[cfg(target_os = "linux")]
impl Drop for FakeZenity {
    fn drop(&mut self) {
        std::env::set_var("PATH", &self.original_path);
        std::env::remove_var("PICKER_RESPONSE");
        std::env::remove_var("PICKER_STATUS");
        std::env::remove_var("PICKER_LOG");
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn act(ui: &MainWindow, key: &str, arg: &str) {
    ui.invoke_act(key.into(), arg.into());
}

fn press_ctrl_key(ui: &MainWindow, key: char) {
    let window = ui.window();
    window.dispatch_event(WindowEvent::KeyPressed {
        text: Key::Control.into(),
    });
    window.dispatch_event(WindowEvent::KeyPressed { text: key.into() });
    window.dispatch_event(WindowEvent::KeyReleased { text: key.into() });
    window.dispatch_event(WindowEvent::KeyReleased {
        text: Key::Control.into(),
    });
}

fn main() {
    synthetic_auth_ui_and_account_isolation();
    synthetic_gui_navigation_resize_theme_and_gold_crud();
}

#[cfg(target_os = "linux")]
fn synthetic_auth_ui_and_account_isolation() {
    if std::env::var_os("DISPLAY").is_none() {
        eprintln!(
            "skipping auth GUI interaction: DISPLAY is not set (run under Xvfb to exercise it)"
        );
        return;
    }
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread;

    fn read_request(stream: &mut std::net::TcpStream) -> String {
        let mut bytes = Vec::new();
        let mut one = [0u8; 1];
        while stream.read_exact(&mut one).is_ok() {
            bytes.push(one[0]);
            if bytes.ends_with(b"\r\n\r\n") {
                break;
            }
            assert!(bytes.len() < 32_768, "bounded fixture headers");
        }
        let header_end = bytes.len();
        let headers = String::from_utf8_lossy(&bytes[..header_end]).to_ascii_lowercase();
        let content_length = headers
            .lines()
            .find_map(|line| line.strip_prefix("content-length: "))
            .and_then(|value| value.trim().parse::<usize>().ok())
            .unwrap_or(0);
        let mut body = vec![0; content_length];
        stream
            .read_exact(&mut body)
            .expect("read fixture request body");
        format!(
            "{}{}",
            String::from_utf8_lossy(&bytes),
            String::from_utf8_lossy(&body)
        )
    }

    let listener = TcpListener::bind("127.0.0.1:0").expect("bind isolated mock API");
    let origin = format!("http://{}", listener.local_addr().unwrap());
    let web = fintrack::web_data::to_web(&fintrack::storage::initial_data())
        .expect("make empty web snapshot");
    let data_response = format!(
        "{{\"version\":\"v1\",\"data\":{}}}",
        serde_json::to_string(&web).unwrap()
    );
    let server = thread::spawn(move || {
        let replies = [
            ("POST /api/v1/auth/register", "202 Accepted", "{}", ""),
            (
                "POST /api/v1/auth/password-reset/request",
                "200 OK",
                "{}",
                "",
            ),
            (
                "POST /api/v1/auth/password-reset/verify",
                "200 OK",
                "{\"token\":\"opaque-test-token\"}",
                "",
            ),
            ("POST /api/v1/auth/password-reset/reset", "200 OK", "{}", ""),
            (
                "POST /api/v1/auth/login",
                "200 OK",
                "{}",
                "Set-Cookie: fintrack_session=fixture; Path=/; HttpOnly\r\n",
            ),
            (
                "GET /api/v1/auth/me",
                "200 OK",
                "{\"user\":{\"id\":\"user-a\",\"name\":\"A User\",\"email\":\"a@example.test\"}}",
                "",
            ),
            (
                "GET /api/v1/bootstrap",
                "200 OK",
                "{\"user\":{\"id\":\"user-a\",\"name\":\"A User\",\"email\":\"a@example.test\"}}",
                "",
            ),
            ("GET /api/v1/data", "200 OK", data_response.as_str(), ""),
            (
                "GET /api/v1/auth/account",
                "200 OK",
                "{\"accountId\":\"user-a\",\"hasPassword\":true}",
                "",
            ),
            (
                "GET /api/v1/bootstrap",
                "200 OK",
                "{\"user\":{\"id\":\"user-a\",\"name\":\"A User\",\"email\":\"a@example.test\"}}",
                "",
            ),
            ("GET /api/v1/auth/accounts", "200 OK", "{\"googleLinked\":true,\"googleEmail\":\"a@example.test\",\"passwordEnabled\":true}", ""),
            (
                "PUT /api/v1/data",
                "409 Conflict",
                "{\"error\":\"Konflik sinkronisasi: versi cloud berubah.\"}",
                "",
            ),
            (
                "GET /api/v1/auth/account",
                "200 OK",
                "{\"accountId\":\"user-b\",\"hasPassword\":false}",
                "",
            ),
            (
                "GET /api/v1/bootstrap",
                "200 OK",
                "{\"user\":{\"id\":\"user-b\",\"name\":\"B User\",\"email\":\"b@example.test\"}}",
                "",
            ),
            ("GET /api/v1/auth/accounts", "200 OK", "{\"googleLinked\":true,\"googleEmail\":\"b@example.test\",\"passwordEnabled\":false}", ""),
            (
                "GET /api/v1/auth/account",
                "200 OK",
                "{\"accountId\":\"user-a\",\"hasPassword\":true}",
                "",
            ),
            (
                "GET /api/v1/bootstrap",
                "200 OK",
                "{\"user\":{\"id\":\"user-a\",\"name\":\"A User\",\"email\":\"a@example.test\"}}",
                "",
            ),
            ("GET /api/v1/auth/accounts", "200 OK", "{\"googleLinked\":true,\"googleEmail\":\"a@example.test\",\"passwordEnabled\":true}", ""),
            (
                "PUT /api/v1/data",
                "409 Conflict",
                "{\"error\":\"Konflik sinkronisasi: versi cloud berubah.\"}",
                "",
            ),
            ("POST /api/v1/auth/logout", "200 OK", "{}", ""),
        ];
        for (expected, status, body, extra) in replies {
            let (mut stream, _) = listener
                .accept()
                .expect("accept only local fixture request");
            let request = read_request(&mut stream);
            assert!(
                request.starts_with(expected),
                "unexpected local fixture route: {request}"
            );
            let response = format!("HTTP/1.1 {status}\r\n{extra}Content-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
            stream
                .write_all(response.as_bytes())
                .expect("write fixture response");
        }
    });

    let root = std::env::temp_dir().join(format!(
        "fintrack-ui-auth-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&root).unwrap();
    let store = Store::open_in_memory().unwrap();
    let (data, rev) = store.load().unwrap();
    let ui = MainWindow::new().expect("create auth UI");
    let controller = controller::install(&ui, store, data, rev, "<memory>".into());
    controller.borrow_mut().configure_runtime(
        origin,
        root.join("accounts"),
        root.join("demo.sqlite3"),
    );
    controller.borrow_mut().init(&ui);
    ui.show().expect("show auth UI under Xvfb");
    ui.window()
        .dispatch_event(WindowEvent::WindowActiveChanged(true));

    fn finish_auth(
        ui: &MainWindow,
        controller: &std::rc::Rc<std::cell::RefCell<controller::Controller>>,
    ) {
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(4);
        while ui.get_auth_busy() && std::time::Instant::now() < deadline {
            controller.borrow_mut().poll_auth_replies();
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        controller.borrow_mut().poll_auth_replies();
        assert!(!ui.get_auth_busy(), "mock auth request completed");
    }
    fn submit(
        ui: &MainWindow,
        controller: &std::rc::Rc<std::cell::RefCell<controller::Controller>>,
        stage: &str,
    ) {
        act(ui, "auth-submit", stage);
        finish_auth(ui, controller);
        assert_eq!(
            ui.get_auth_error().as_str(),
            "",
            "expected mock account flow success"
        );
    }

    act(&ui, "auth-submit", "signin");
    assert!(
        ui.get_auth_error().contains("email"),
        "inline validation blocks malformed login before any API request"
    );
    act(&ui, "auth-view", "register");
    ui.set_auth_name("A User".into());
    ui.set_auth_email("a@example.test".into());
    ui.set_auth_password("initial-pass-1".into());
    submit(&ui, &controller, "register");
    assert_eq!(ui.get_auth_view().as_str(), "signin");
    act(&ui, "auth-view", "forgot");
    submit(&ui, &controller, "forgot");
    assert_eq!(ui.get_auth_view().as_str(), "verify");
    ui.set_auth_code("123456".into());
    submit(&ui, &controller, "verify");
    assert_eq!(ui.get_auth_view().as_str(), "reset");
    ui.set_auth_password("replacement-pass-2".into());
    submit(&ui, &controller, "reset");
    assert_eq!(ui.get_auth_view().as_str(), "signin");
    ui.set_auth_password("replacement-pass-2".into());
    submit(&ui, &controller, "signin");
    assert_eq!(ui.get_auth_view().as_str(), "main");
    assert_eq!(ui.get_auth_user().as_str(), "A User");

    act(&ui, "nav", "wallets");
    act(&ui, "new-wallet", "");
    ui.set_f_name("Private A wallet".into());
    ui.set_f_opening("0".into());
    ui.set_f_color("#6b9071".into());
    act(&ui, "wallet-save", "");
    assert_eq!(ui.get_wallet_rows().row_count(), 2);

    act(&ui, "nav", "transactions");
    act(&ui, "new-entry", "");
    ui.set_f_title("Local dirty edit".into());
    ui.set_f_amount("1,000".into());
    ui.set_f_date(
        chrono::Local::now()
            .date_naive()
            .format("%Y-%m-%d")
            .to_string()
            .into(),
    );
    ui.set_f_wallet(0);
    act(&ui, "entry-save", "");
    assert_eq!(ui.get_tx_rows().row_count(), 1);
    ui.set_tx_search("Local dirty edit".into());
    act(&ui, "tx-filter", "");
    assert_eq!(ui.get_tx_rows().row_count(), 1);
    act(&ui, "sync-now", "");
    finish_auth(&ui, &controller);
    assert!(ui.get_auth_status().contains("Konflik sinkronisasi"));
    assert_eq!(
        ui.get_tx_rows().row_count(),
        1,
        "409 keeps unsynced local edit intact"
    );

    let account_a = fintrack::auth::AuthSession {
        user_id: "user-a".into(),
        name: "A User".into(),
        email: "a@example.test".into(),
    };
    let account_b = fintrack::auth::AuthSession {
        user_id: "user-b".into(),
        name: "B User".into(),
        email: "b@example.test".into(),
    };
    let empty = fintrack::auth::SyncSnapshot {
        data: fintrack::storage::initial_data(),
        version: "b1".into(),
    };
    let orphan_path =
        fintrack::storage::account_db_path_under(&root.join("accounts"), "user-b").unwrap();
    let _orphan_store = Store::open(&orphan_path).unwrap();
    controller
        .borrow_mut()
        .set_authenticated_session(account_b, empty)
        .unwrap();
    finish_auth(&ui, &controller);
    assert!(
        ui.get_auth_status().contains("data cloud dimuat"),
        "untouched revision-1 account seed retries initial cloud import"
    );
    assert_eq!(
        ui.get_tx_rows().row_count(),
        0,
        "another account never sees account A rows"
    );
    assert_eq!(ui.get_wallet_rows().row_count(), 1);
    assert_eq!(ui.get_tx_search().as_str(), "");
    let empty_again = fintrack::auth::SyncSnapshot {
        data: fintrack::storage::initial_data(),
        version: "v1".into(),
    };
    controller
        .borrow_mut()
        .set_authenticated_session(account_a, empty_again)
        .unwrap();
    finish_auth(&ui, &controller);
    assert_eq!(
        ui.get_tx_rows().row_count(),
        1,
        "switching back restores account A local rows"
    );
    assert_eq!(ui.get_wallet_rows().row_count(), 2);

    act(&ui, "sync-now", "");
    finish_auth(&ui, &controller);
    assert!(ui.get_auth_status().contains("Konflik sinkronisasi"));

    act(&ui, "auth-logout", "");
    assert_eq!(
        ui.get_auth_view().as_str(),
        "signin",
        "logout immediately clears the visible account"
    );
    finish_auth(&ui, &controller);
    server
        .join()
        .expect("local API fixture finished all expected routes");

    controller.borrow_mut().resume_session(&ui);
    finish_auth(&ui, &controller);
    assert_eq!(
        ui.get_auth_view().as_str(),
        "signin",
        "restart after logout remains signed out"
    );

    act(&ui, "auth-demo", "");
    assert_eq!(
        ui.get_auth_view().as_str(),
        "main",
        "demo opens only after explicit action"
    );
    assert_eq!(ui.get_auth_user().as_str(), "Demo lokal");
    assert!(ui.get_is_demo());
    act(&ui, "auth-logout", "");
    assert_eq!(ui.get_auth_view().as_str(), "signin");
    assert!(!ui.get_is_demo());
    let _ = std::fs::remove_dir_all(root);
}

#[cfg(not(target_os = "linux"))]
fn synthetic_auth_ui_and_account_isolation() {}

fn synthetic_gui_navigation_resize_theme_and_gold_crud() {
    if cfg!(target_os = "linux") && std::env::var_os("DISPLAY").is_none() {
        eprintln!("skipping GUI interaction: DISPLAY is not set (run under Xvfb to exercise it)");
        return;
    }

    let mut store = Store::open_in_memory().expect("create isolated in-memory store");
    let (mut data, revision) = store.load().expect("load initial state");
    data.wallets[0].opening_balance = 100_000;
    let revision = store
        .save(&data, revision)
        .expect("seed test wallet balance");
    let ui = MainWindow::new().expect("create Slint window");
    let controller = controller::install(&ui, store, data, revision, "<memory>".into());
    controller.borrow_mut().init(&ui);
    act(&ui, "auth-submit", "signin");
    assert!(ui.get_auth_error().contains("email"));
    assert!(!ui.get_auth_busy(), "invalid email is rejected locally");
    let isolated = std::env::temp_dir().join(format!("fintrack-no-session-{}", std::process::id()));
    controller.borrow_mut().configure_runtime(
        "http://127.0.0.1:1".into(),
        isolated.join("accounts"),
        isolated.join("demo.sqlite3"),
    );
    controller.borrow_mut().resume_session(&ui);
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(2);
    while ui.get_auth_busy() && std::time::Instant::now() < deadline {
        controller.borrow_mut().poll_auth_replies();
        std::thread::sleep(std::time::Duration::from_millis(5));
    }
    controller.borrow_mut().poll_auth_replies();
    assert!(
        !ui.get_auth_busy(),
        "empty isolated session resolves locally"
    );
    assert_eq!(ui.get_auth_view().as_str(), "signin");
    let _ = std::fs::remove_dir_all(isolated);
    ui.show().expect("show Slint window under Xvfb");
    ui.window()
        .dispatch_event(WindowEvent::WindowActiveChanged(true));

    assert_eq!(ui.get_auth_view().as_str(), "signin");
    press_ctrl_key(&ui, 'n');
    assert_eq!(
        ui.get_form_kind().as_str(),
        "",
        "signed-out keyboard shortcuts are gated"
    );
    controller.borrow_mut().set_signed_out();
    assert_eq!(ui.get_auth_view().as_str(), "signin");
    ui.set_auth_view("main".into());
    act(&ui, "rep-range", "");

    act(&ui, "nav", "budgets");
    act(&ui, "new-budget", "");
    ui.set_f_budget_limit("5,000".into());
    ui.set_f_budget_period(3);
    act(&ui, "budget-save", "");
    assert_eq!(
        ui.get_budget_rows().row_count(),
        1,
        "monthly recurring budget can be created from the actual UI callback"
    );

    assert_eq!(ui.get_page().as_str(), "budgets");
    ui.window().set_size(slint::LogicalSize::new(640.0, 700.0));
    assert!(
        ui.window().size().width <= 800,
        "compact dock must be reachable at 640 px"
    );
    press_ctrl_key(&ui, '2');
    assert_eq!(ui.get_page().as_str(), "transactions");
    press_ctrl_key(&ui, '8');
    assert_eq!(ui.get_page().as_str(), "settings");

    ui.window().set_size(slint::LogicalSize::new(1100.0, 760.0));
    assert!(
        ui.window().size().width >= 1000,
        "wide layout must resize upward"
    );
    ui.global::<Theme>().set_dark(true);
    assert!(ui.global::<Theme>().get_dark());
    ui.global::<Theme>().set_dark(false);
    assert!(!ui.global::<Theme>().get_dark());

    act(&ui, "new-wallet", "");
    ui.set_f_name("Smoke target".into());
    ui.set_f_opening("0".into());
    ui.set_f_color("#6b9071".into());
    act(&ui, "wallet-save", "");

    act(&ui, "nav", "transactions");
    act(&ui, "new-entry", "");
    ui.set_f_kind(0);
    act(&ui, "entry-kind", "0");
    ui.set_f_title("Smoke expense".into());
    ui.set_f_amount("1,000".into());
    ui.set_f_date(
        chrono::Local::now()
            .date_naive()
            .format("%Y-%m-%d")
            .to_string()
            .into(),
    );
    ui.set_f_wallet(0);
    ui.set_f_category(0);
    act(&ui, "entry-save", "");
    let expense = ui.get_tx_rows().row_data(0).expect("created expense row");
    assert_eq!(expense.title.as_str(), "Smoke expense");
    act(&ui, "tx-edit", expense.id.as_str());
    ui.set_f_title("Updated expense".into());
    act(&ui, "entry-save", "");
    assert_eq!(
        ui.get_tx_rows().row_data(0).unwrap().title.as_str(),
        "Updated expense"
    );
    let expense_id = ui.get_tx_rows().row_data(0).unwrap().id;
    act(&ui, "tx-del", expense_id.as_str());
    act(&ui, "confirm-yes", "");
    assert_eq!(
        ui.get_tx_rows().row_count(),
        0,
        "expense delete should refresh the UI model"
    );

    act(&ui, "new-entry", "");
    ui.set_f_kind(2);
    act(&ui, "entry-kind", "2");
    ui.set_f_title("Smoke transfer".into());
    ui.set_f_amount("1,000".into());
    ui.set_f_date(
        chrono::Local::now()
            .date_naive()
            .format("%Y-%m-%d")
            .to_string()
            .into(),
    );
    ui.set_f_wallet(0);
    ui.set_f_target(1);
    act(&ui, "entry-save", "");
    let transfer = ui.get_tx_rows().row_data(0).expect("created transfer row");
    assert_eq!(transfer.title.as_str(), "Smoke transfer");
    act(&ui, "tx-edit", transfer.id.as_str());
    ui.set_f_title("Updated transfer".into());
    act(&ui, "entry-save", "");
    assert_eq!(
        ui.get_tx_rows().row_data(0).unwrap().title.as_str(),
        "Updated transfer"
    );
    let transfer_id = ui.get_tx_rows().row_data(0).unwrap().id;
    act(&ui, "tx-del", transfer_id.as_str());
    act(&ui, "confirm-yes", "");
    assert_eq!(
        ui.get_tx_rows().row_count(),
        0,
        "transfer delete should refresh the UI model"
    );

    act(&ui, "nav", "wallets");
    let cash_balance_before_gold = ui.get_wallet_rows().row_data(0).unwrap().amount;
    act(&ui, "nav", "investments");
    act(&ui, "new-gold", "");
    assert_eq!(ui.get_form_kind().as_str(), "gold");
    ui.set_f_gold_name("Smoke gold".into());
    ui.set_f_gold_grams("2.500000".into());
    ui.set_f_gold_cost("1 000 000".into());
    ui.set_f_gold_quote("1 100 000".into());
    ui.set_f_gold_target("3 025 000".into());
    act(&ui, "gold-save", "");

    let rows = ui.get_inv_gold_rows();
    assert_eq!(
        rows.row_count(),
        1,
        "gold create should refresh the UI model; form={} error={} notice={}",
        ui.get_form_kind(),
        ui.get_form_error(),
        ui.get_notice()
    );
    let created = rows.row_data(0).expect("created gold row");
    assert_eq!(created.title.as_str(), "Smoke gold");
    assert!(
        created.ratio > 0.90 && created.ratio < 0.92,
        "gold target progress should be exposed to the UI"
    );
    assert_eq!(
        ui.get_inv_gold_history().row_count(),
        0,
        "wallet creation is not a gram movement"
    );

    act(&ui, "gold-movement", created.id.as_str());
    assert_eq!(ui.get_form_kind().as_str(), "gold-movement");
    ui.set_f_gold_movement_kind(0);
    ui.set_f_gold_movement_grams("0.000001".into());
    ui.set_f_gold_movement_date(
        chrono::Local::now()
            .date_naive()
            .format("%Y-%m-%d")
            .to_string()
            .into(),
    );
    ui.set_f_gold_movement_wallet_idx(1);
    act(&ui, "gold-movement-save", "");
    assert_eq!(
        ui.get_inv_gold_history().row_count(),
        1,
        "one microgram deposit should append movement history"
    );
    let after_microgram = ui.get_inv_gold_rows().row_data(0).unwrap();
    assert!(after_microgram.sub.as_str().contains("2,500001"));
    assert!(after_microgram.category.as_str().contains("Saldo awal"));
    assert!(after_microgram.status.as_str().contains("3.025.000"));
    let deposit_row = ui.get_inv_gold_history().row_data(0).unwrap();
    assert!(deposit_row.amount.as_str().starts_with('+'));
    assert!(deposit_row.status.as_str().contains("2,500001"));

    act(&ui, "gold-movement", created.id.as_str());
    ui.set_f_gold_movement_kind(1);
    ui.set_f_gold_movement_grams("3.000000".into());
    ui.set_f_gold_movement_date(
        chrono::Local::now()
            .date_naive()
            .format("%Y-%m-%d")
            .to_string()
            .into(),
    );
    act(&ui, "gold-movement-save", "");
    assert!(
        !ui.get_form_error().is_empty(),
        "withdrawal larger than FIFO balance should be rejected"
    );
    assert_eq!(ui.get_inv_gold_history().row_count(), 1);
    assert!(ui
        .get_inv_gold_rows()
        .row_data(0)
        .unwrap()
        .sub
        .as_str()
        .contains("2,500001"));

    ui.set_f_gold_movement_grams("0.125000".into());
    act(&ui, "gold-movement-save", "");
    assert_eq!(
        ui.get_inv_gold_history().row_count(),
        2,
        "valid withdrawal should append movement history"
    );
    assert!(ui
        .get_inv_gold_rows()
        .row_data(0)
        .unwrap()
        .sub
        .as_str()
        .contains("2,375001"));
    assert!(ui
        .get_inv_gold_history()
        .row_data(0)
        .unwrap()
        .amount
        .as_str()
        .starts_with('−'));
    assert!(ui
        .get_inv_gold_history()
        .row_data(0)
        .unwrap()
        .status
        .as_str()
        .contains("2,375001"));
    act(&ui, "nav", "wallets");
    assert_eq!(
        ui.get_wallet_rows().row_data(0).unwrap().amount,
        cash_balance_before_gold,
        "gold movements must not change any IDR wallet balance"
    );

    act(&ui, "nav", "investments");
    act(&ui, "gold-edit", created.id.as_str());
    ui.set_f_gold_name("Updated gold".into());
    act(&ui, "gold-save", "");
    let updated = ui
        .get_inv_gold_rows()
        .row_data(0)
        .expect("updated gold row");
    assert_eq!(updated.title.as_str(), "Updated gold");
    assert_eq!(
        ui.get_inv_gold_history().row_count(),
        2,
        "editing a wallet must preserve movement history"
    );

    act(&ui, "gold-del", updated.id.as_str());
    assert_eq!(
        ui.get_inv_gold_rows().row_count(),
        1,
        "gold wallet with movement history cannot be deleted"
    );
    assert_eq!(ui.get_inv_gold_history().row_count(), 2);

    #[cfg(target_os = "linux")]
    {
        let picker = FakeZenity::new();
        let backup = picker.root.join("backup-üji.json");
        picker.choose(&backup);
        act(&ui, "set-backup-pick", "");
        assert!(
            backup.is_file(),
            "backup picker should create the selected file"
        );
        let backup_bytes = fs::read(&backup).expect("read synthetic backup");
        let backup_wrapper: serde_json::Value =
            serde_json::from_slice(&backup_bytes).expect("parse backup JSON");
        let mut legacy = backup_wrapper
            .get("data")
            .cloned()
            .expect("Web backup wrapper contains snapshot data");
        let entries = legacy["entries"]
            .as_array_mut()
            .expect("legacy Web snapshot has entries");
        entries.retain(|entry| entry.get("goldMovement").is_none());
        let legacy_backup = picker.root.join("backup-v1.json");
        fs::write(
            &legacy_backup,
            serde_json::to_vec(&legacy).expect("serialize legacy Web snapshot"),
        )
        .expect("write isolated v1 JSON fixture");

        picker.choose(&backup);
        act(&ui, "set-backup-pick", "");
        assert_eq!(
            fs::read(&backup).unwrap(),
            backup_bytes,
            "existing backup must be preserved"
        );

        picker.choose(&legacy_backup);
        act(&ui, "set-restore-pick", "");
        assert_eq!(
            ui.get_form_kind().as_str(),
            "confirm",
            "restore picker should ask before replacing data"
        );
        act(&ui, "close", "");
        act(&ui, "nav", "investments");
        assert_eq!(
            ui.get_inv_gold_history().row_count(),
            2,
            "cancelled restore must preserve current movement history"
        );

        act(&ui, "nav", "transactions");
        let receipt = picker.root.join("struk-東京.png");
        let receipt_bytes = b"\x89PNG\r\n\x1a\nsynthetic png";
        fs::write(&receipt, receipt_bytes).expect("write isolated fake PNG");
        act(&ui, "new-entry", "");
        ui.set_f_title("Receipt smoke".into());
        ui.set_f_amount("500".into());
        ui.set_f_date(
            chrono::Local::now()
                .date_naive()
                .format("%Y-%m-%d")
                .to_string()
                .into(),
        );
        ui.set_f_wallet(0);
        picker.choose(&receipt);
        act(&ui, "entry-receipt-pick", "");
        assert_eq!(ui.get_f_receipt_path().as_str(), receipt.to_string_lossy());
        act(&ui, "entry-save", "");
        let receipt_entry = ui.get_tx_rows().row_data(0).expect("receipt transaction");
        assert!(receipt_entry.has_receipt);

        let receipt_export = picker.root.join("struk-hasil-東京.png");
        picker.choose(&receipt_export);
        act(&ui, "entry-receipt-export", receipt_entry.id.as_str());
        assert_eq!(
            fs::read(&receipt_export).expect("read exported image"),
            receipt_bytes
        );

        act(&ui, "nav", "reports");
        let csv_path = picker.root.join("Laporan-finansial-é.csv");
        picker.choose(&csv_path);
        act(&ui, "rep-csv", "");
        let csv = fs::read(&csv_path).unwrap_or_else(|error| {
            panic!(
                "read Unicode-path CSV export: {error}; status={} notice={} picker-log={}",
                ui.get_rep_status(),
                ui.get_notice(),
                picker.log()
            )
        });
        assert!(
            csv.starts_with(&[0xef, 0xbb, 0xbf]),
            "CSV export keeps UTF-8 BOM"
        );

        let cancelled_pdf = picker.root.join("cancelled-report.pdf");
        picker.cancel();
        act(&ui, "rep-pdf", "");
        assert!(
            !cancelled_pdf.exists(),
            "cancelled picker must not write a report"
        );

        let protected_path = picker.root.join("existing.csv");
        fs::write(&protected_path, b"keep existing data").expect("create protected output");
        picker.choose(&protected_path);
        act(&ui, "tx-csv", "");
        assert_eq!(
            fs::read(&protected_path).unwrap(),
            b"keep existing data",
            "export must not overwrite an existing file"
        );

        picker.choose(&legacy_backup);
        act(&ui, "set-restore-pick", "");
        assert_eq!(ui.get_form_kind().as_str(), "confirm");
        act(&ui, "confirm-yes", "");
        act(&ui, "nav", "transactions");
        assert_eq!(
            ui.get_tx_rows().row_count(),
            0,
            "confirmed v1 JSON restore replaces current transactions"
        );
        act(&ui, "nav", "investments");
        assert_eq!(
            ui.get_inv_gold_history().row_count(),
            0,
            "missing v1 history deserializes as empty"
        );

        let log = picker.log();
        assert!(
            log.contains("--save"),
            "fake zenity should cover save dialogs"
        );
        assert!(
            log.contains("--file-selection"),
            "fake zenity should cover open dialogs"
        );
    }
}
