use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::PathBuf;
#[cfg(desktop)]
use tauri::{
    menu::{Menu, MenuItem, Submenu},
    webview::NewWindowResponse,
};
use tauri::{AppHandle, Manager, Url, WebviewWindow, WebviewWindowBuilder};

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

const FINTRACK_HOST: &str = "fintrack-web671.vercel.app";
#[cfg(desktop)]
const LOCAL_MODE_MENU: &str = "local-mode";

fn trusted_https(url: &Url) -> bool {
    url.scheme() == "https"
        && url.port_or_known_default() == Some(443)
        && url.username().is_empty()
        && url.password().is_none()
}

fn is_fintrack(url: &Url) -> bool {
    trusted_https(url) && url.host_str() == Some(FINTRACK_HOST)
}

#[cfg(any(desktop, test))]
fn is_public_link(url: &Url) -> bool {
    trusted_https(url)
        && match url.host_str() {
            Some("github.com") => matches!(
                url.path(),
                "/Reliaaaa/FinTrack-Web" | "/Reliaaaa/FinTrack-Web/"
            ),
            Some("goldprice.dev") => url.path() == "/",
            _ => false,
        }
}

fn local_url(app: &AppHandle) -> Url {
    if tauri::is_dev() {
        if let Some(url) = &app.config().build.dev_url {
            return url.clone();
        }
    }
    let url = if cfg!(target_os = "android") {
        "https://tauri.localhost/"
    } else if cfg!(windows) {
        "http://tauri.localhost/"
    } else {
        "tauri://localhost/"
    };
    Url::parse(url).expect("Valid local FinTrack URL")
}

fn is_app_navigation(url: &Url, local: &Url) -> bool {
    is_fintrack(url)
        || (url.scheme() == local.scheme()
            && url.host_str() == local.host_str()
            && url.port_or_known_default() == local.port_or_known_default()
            && url.username().is_empty()
            && url.password().is_none())
}

#[tauri::command]
async fn open_web_account(window: WebviewWindow) -> Result<(), String> {
    let login =
        Url::parse(&format!("https://{FINTRACK_HOST}/login")).map_err(|error| error.to_string())?;
    window.navigate(login).map_err(|error| error.to_string())
}

#[derive(Serialize)]
struct GoldResponse {
    status: u16,
    body: String,
}

#[tauri::command]
async fn load_live_gold() -> Result<GoldResponse, String> {
    let builder = reqwest::Client::builder();
    #[cfg(target_os = "android")]
    let builder = {
        let roots =
            rustls::RootCertStore::from_iter(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
        let tls = rustls::ClientConfig::builder_with_provider(
            rustls::crypto::aws_lc_rs::default_provider().into(),
        )
        .with_safe_default_protocol_versions()
        .map_err(|error| error.to_string())?
        .with_root_certificates(roots)
        .with_no_client_auth();
        builder.tls_backend_preconfigured(tls)
    };
    let client = builder
        .timeout(std::time::Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .get(format!("https://{FINTRACK_HOST}/api/v1/gold/spot"))
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let status = response.status().as_u16();
    let body = response.text().await.map_err(|error| error.to_string())?;
    Ok(GoldResponse { status, body })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let local = local_url(app.handle());
            let config = &app.config().app.windows[0];
            #[cfg(desktop)]
            let return_url = local.clone();
            let window = WebviewWindowBuilder::from_config(app, config)?
                .on_navigation(move |url| is_app_navigation(url, &local));
            #[cfg(desktop)]
            let window = {
                let offline =
                    MenuItem::with_id(app, LOCAL_MODE_MENU, "Mode lokal", true, None::<&str>)?;
                let fintrack = Submenu::with_items(app, "FinTrack", true, &[&offline])?;
                let menu = Menu::with_items(app, &[&fintrack])?;
                window
                    .menu(menu)
                    .on_menu_event(move |window, event| {
                        if event.id() == LOCAL_MODE_MENU {
                            if let Some(webview) =
                                window.app_handle().get_webview_window(window.label())
                            {
                                let _ = webview.navigate(return_url.clone());
                            }
                        }
                    })
                    .on_new_window(|url, _features| {
                        if is_public_link(&url) {
                            NewWindowResponse::Allow
                        } else {
                            NewWindowResponse::Deny
                        }
                    })
            };
            window.build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_finances,
            save_finances,
            open_web_account,
            load_live_gold
        ])
        .run(tauri::generate_context!())
        .expect("Gagal membuka FinTrack");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn online_window_navigation_stays_on_the_fintrack_origin() {
        for input in [
            "https://fintrack-web671.vercel.app/login",
            "https://fintrack-web671.vercel.app:443/transactions",
        ] {
            assert!(is_fintrack(&Url::parse(input).unwrap()), "{input}");
        }
        for input in [
            "http://fintrack-web671.vercel.app/",
            "https://fintrack-web671.vercel.app.example.com/",
            "https://fintrack-web671.vercel.app:8443/",
            "https://other@fintrack-web671.vercel.app/",
            "https://fintrack-web671.vercel.app@other.example/",
            "https://fintrack-web-beta.vercel.app/",
        ] {
            assert!(!is_fintrack(&Url::parse(input).unwrap()), "{input}");
        }
        assert!(is_public_link(
            &Url::parse("https://github.com/Reliaaaa/FinTrack-Web#readme").unwrap()
        ));
        assert!(is_public_link(
            &Url::parse("https://goldprice.dev").unwrap()
        ));
        assert!(!is_public_link(
            &Url::parse("https://github.com/other").unwrap()
        ));
    }

    #[test]
    fn same_window_can_return_to_bundled_assets_without_allowing_other_origins() {
        let android = Url::parse("https://tauri.localhost/").unwrap();
        assert!(is_app_navigation(&android, &android));
        assert!(!is_app_navigation(
            &Url::parse("http://tauri.localhost/").unwrap(),
            &android
        ));
        let local = Url::parse("http://tauri.localhost/").unwrap();
        for input in [
            "http://tauri.localhost/#transactions",
            "https://fintrack-web671.vercel.app/login",
        ] {
            assert!(is_app_navigation(&Url::parse(input).unwrap(), &local));
        }
        for input in [
            "http://tauri.localhost:8080/",
            "http://tauri.localhost.example.com/",
            "https://fintrack-web-beta.vercel.app/",
        ] {
            assert!(!is_app_navigation(&Url::parse(input).unwrap(), &local));
        }
    }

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
