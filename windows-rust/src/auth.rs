//! FinTrack account API client. Requests are bounded by a short timeout and never log
//! request bodies, cookies, reset tokens, or provider credentials.
#![allow(clippy::items_after_test_module)]

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::time::Duration;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use reqwest::blocking::{Client, RequestBuilder, Response};
use reqwest::header::{
    HeaderMap, HeaderValue, ACCEPT, CACHE_CONTROL, CONTENT_TYPE, COOKIE, ORIGIN,
};
use serde::{Deserialize, Serialize};

use crate::{model::FinanceData, web_data};

pub const DEFAULT_API_ORIGIN: &str = "https://fintrack-web671.vercel.app";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(8);
const COOKIE_FILE: &str = "session.dpapi";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuthSession {
    pub user_id: String,
    pub name: String,
    pub email: String,
}

#[derive(Debug, Clone)]
pub struct SyncSnapshot {
    pub data: FinanceData,
    pub version: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct RegisterBody<'a> {
    name: &'a str,
    email: &'a str,
    password: &'a str,
}
#[derive(Debug, Serialize)]
struct EmailBody<'a> {
    email: &'a str,
}
#[derive(Debug, Serialize)]
struct VerifyBody<'a> {
    email: &'a str,
    otp: &'a str,
}
#[derive(Debug, Serialize)]
struct ResetBody<'a> {
    email: &'a str,
    token: &'a str,
    password: &'a str,
}
#[derive(Debug, Deserialize)]
struct MeResponse {
    user: MeUser,
}
#[derive(Debug, Deserialize)]
struct MeUser {
    id: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    email: String,
}
#[derive(Debug, Deserialize)]
struct BrowserExchangeResponse {
    intent: String,
}
#[derive(Debug, Deserialize)]
struct DataResponse {
    data: serde_json::Value,
    version: String,
}
#[derive(Debug, Deserialize)]
struct VersionResponse {
    version: String,
}
#[derive(Debug, Deserialize)]
struct ApiError {
    error: Option<String>,
}

/// A cookie-based client for the existing Better Auth routes.
/// `base_url` must be an HTTPS origin, or localhost/http for isolated development fixtures.
pub struct AuthClient {
    base_url: String,
    client: Client,
    cookie: Option<String>,
}

impl AuthClient {
    pub fn new(base_url: impl Into<String>) -> Result<Self, String> {
        Self::with_timeout(base_url, REQUEST_TIMEOUT)
    }

    /// Allows isolated local fixtures to exercise timeout behavior without contacting a real API.
    pub fn with_timeout(base_url: impl Into<String>, timeout: Duration) -> Result<Self, String> {
        let base_url = normalize_origin(&base_url.into())?;
        let client = Client::builder()
            .timeout(timeout)
            .connect_timeout(timeout.min(Duration::from_secs(4)))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|_| "Tidak dapat menyiapkan koneksi akun.".to_string())?;
        let cookie = load_cookie(&base_url);
        Ok(Self {
            base_url,
            client,
            cookie,
        })
    }

    /// Production origin is compiled in; changing it requires an explicit constructor call.
    pub fn production() -> Result<Self, String> {
        Self::new(DEFAULT_API_ORIGIN)
    }
    pub fn base_url(&self) -> &str {
        &self.base_url
    }
    pub fn origin(&self) -> &str {
        &self.base_url
    }

    pub fn resume(&mut self) -> Result<Option<AuthSession>, String> {
        if self.cookie.is_none() {
            return Ok(None);
        }
        match self.request("GET", "/api/v1/auth/me").send() {
            Ok(response) if response.status().is_success() => {
                let user = response
                    .json::<MeResponse>()
                    .map_err(|_| "Respons sesi akun tidak valid.".to_string())?
                    .user;
                Ok(Some(AuthSession {
                    user_id: user.id,
                    name: user.name,
                    email: user.email,
                }))
            }
            Ok(response) if response.status().as_u16() == 401 => {
                self.clear_session()?;
                Ok(None)
            }
            Ok(_) | Err(_) => Ok(None),
        }
    }

    pub fn login(&mut self, email: &str, password: &str) -> Result<AuthSession, String> {
        self.clear_session()?;
        let response = self
            .request("POST", "/api/v1/auth/login")
            .json(&serde_json::json!({"email": email, "password": password}))
            .send()
            .map_err(|_| "Tidak dapat terhubung ke layanan akun.".to_string())?;
        self.cookie = self.capture_cookies(&response);
        if !response.status().is_success() {
            let error = api_error(response);
            let _ = self.clear_session();
            return Err(error);
        }
        match self.current_session() {
            Ok(mut session) => {
                let profile = match self.bootstrap_profile() {
                    Ok(profile) => profile,
                    Err(error) => {
                        let _ = self.clear_session();
                        return Err(error);
                    }
                };
                if profile.id != session.user_id
                    || !profile.email.eq_ignore_ascii_case(email.trim())
                {
                    let _ = self.clear_session();
                    return Err(
                        "Akun yang dikembalikan layanan tidak cocok dengan alamat masuk.".into(),
                    );
                }
                session.name = profile.name;
                session.email = profile.email;
                if let Err(error) = self.persist_cookie() {
                    let _ = self.clear_session();
                    return Err(error);
                }
                Ok(session)
            }
            Err(error) => {
                let _ = self.clear_session();
                Err(error)
            }
        }
    }

    pub fn register(&mut self, name: &str, email: &str, password: &str) -> Result<(), String> {
        let response = self
            .request("POST", "/api/v1/auth/register")
            .json(&RegisterBody {
                name,
                email,
                password,
            })
            .send()
            .map_err(|_| "Tidak dapat terhubung ke layanan akun.".to_string())?;
        if response.status().as_u16() == 202 || response.status().is_success() {
            Ok(())
        } else {
            Err(api_error(response))
        }
    }

    pub fn request_password_reset(&self, email: &str) -> Result<(), String> {
        let response = self
            .request("POST", "/api/v1/auth/password-reset/request")
            .json(&EmailBody { email })
            .send()
            .map_err(|_| "Tidak dapat terhubung ke layanan akun.".to_string())?;
        if response.status().is_success() {
            Ok(())
        } else {
            Err(api_error(response))
        }
    }

    pub fn verify_password_reset(&self, email: &str, otp: &str) -> Result<String, String> {
        #[derive(Deserialize)]
        struct Token {
            token: String,
        }
        let response = self
            .request("POST", "/api/v1/auth/password-reset/verify")
            .json(&VerifyBody { email, otp })
            .send()
            .map_err(|_| "Tidak dapat terhubung ke layanan akun.".to_string())?;
        if !response.status().is_success() {
            return Err(api_error(response));
        }
        response
            .json::<Token>()
            .map(|r| r.token)
            .map_err(|_| "Respons reset kata sandi tidak valid.".to_string())
    }

    pub fn reset_password(&self, email: &str, token: &str, password: &str) -> Result<(), String> {
        let response = self
            .request("POST", "/api/v1/auth/password-reset/reset")
            .json(&ResetBody {
                email,
                token,
                password,
            })
            .send()
            .map_err(|_| "Tidak dapat terhubung ke layanan akun.".to_string())?;
        if response.status().is_success() {
            Ok(())
        } else {
            Err(api_error(response))
        }
    }

    pub fn logout(&mut self) -> Result<(), String> {
        let remote = if self.cookie.is_none() {
            Ok(())
        } else {
            self.request("POST", "/api/v1/auth/logout")
                .send()
                .map_err(|_| "Tidak dapat menghubungi layanan untuk mencabut sesi.".to_string())
                .and_then(|response| {
                    if response.status().is_success() {
                        Ok(())
                    } else {
                        Err(api_error(response))
                    }
                })
        };
        self.cookie = None;
        let local = delete_cookie(&self.base_url);
        local?;
        remote
    }

    /// Erases only the local session, for an explicit signed-out shell after a failed revoke.
    pub fn logout_local(&mut self) -> Result<(), String> {
        self.clear_session()
    }

    pub fn fetch_data(&self) -> Result<SyncSnapshot, String> {
        let response = self
            .request("GET", "/api/v1/data")
            .send()
            .map_err(|_| "Tidak dapat mengambil data akun.".to_string())?;
        if !response.status().is_success() {
            return Err(api_error(response));
        }
        let r = response
            .json::<DataResponse>()
            .map_err(|_| "Respons data akun tidak valid.".to_string())?;
        Ok(SyncSnapshot {
            data: web_data::from_web(r.data)?,
            version: r.version,
        })
    }

    pub fn put_data(
        &self,
        account_id: &str,
        version: &str,
        data: &FinanceData,
    ) -> Result<String, String> {
        let web = web_data::to_web(data)?;
        let body = serde_json::json!({"accountId": account_id, "version": version, "data": web});
        let response = self
            .request("PUT", "/api/v1/data")
            .json(&body)
            .send()
            .map_err(|_| "Tidak dapat menyimpan data akun.".to_string())?;
        if !response.status().is_success() {
            return Err(api_error(response));
        }
        response
            .json::<VersionResponse>()
            .map(|r| r.version)
            .map_err(|_| "Respons penyimpanan akun tidak valid.".to_string())
    }

    /// Browser OAuth code exchange integration: the caller must only pass a code received
    /// on its own loopback listener after validating the random state and PKCE verifier.
    pub fn exchange_browser_code(
        &mut self,
        code: &str,
        verifier: &str,
        redirect_uri: &str,
    ) -> Result<AuthSession, String> {
        self.exchange_browser_code_for(code, verifier, redirect_uri, None, None)
    }

    fn exchange_browser_code_for(
        &mut self,
        code: &str,
        verifier: &str,
        redirect_uri: &str,
        expected_user_id: Option<&str>,
        expected_intent: Option<&str>,
    ) -> Result<AuthSession, String> {
        if code.is_empty()
            || code.len() > 512
            || !code
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
            || verifier.len() < 43
            || verifier.len() > 128
            || !verifier
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
            || !valid_loopback_uri(redirect_uri)
        {
            return Err("Respons sambungan desktop tidak valid.".into());
        }
        let response = self
            .request("POST", "/api/v1/auth/native/browser/exchange")
            .json(
                &serde_json::json!({"code": code,"verifier": verifier,"redirectUri": redirect_uri}),
            )
            .send()
            .map_err(|_| "Tidak dapat menyelesaikan masuk Google.".to_string())?;
        let prior_cookie = self.cookie.clone();
        let Some(candidate) = self.capture_cookies(&response) else {
            return if response.status().is_success() {
                Err("Layanan tidak memberikan sesi desktop.".into())
            } else {
                Err(api_error(response))
            };
        };
        if !response.status().is_success() {
            return Err(api_error(response));
        }
        let exchange = response
            .json::<BrowserExchangeResponse>()
            .map_err(|_| "Respons sambungan desktop tidak valid.".to_string())?;
        if expected_intent.is_some_and(|expected| expected != exchange.intent) {
            self.cookie = Some(candidate);
            self.revoke_current_cookie();
            self.cookie = prior_cookie;
            return Err(
                "Browser menyelesaikan jenis sambungan yang berbeda dari permintaan desktop."
                    .into(),
            );
        }
        self.cookie = Some(candidate);
        match self.current_session() {
            Ok(session) if expected_user_id.is_none_or(|expected| expected == session.user_id) => {
                if let Err(error) = self.persist_cookie() {
                    self.revoke_current_cookie();
                    self.cookie = prior_cookie;
                    return Err(error);
                }
                Ok(session)
            }
            Ok(_) => {
                self.revoke_current_cookie();
                self.cookie = prior_cookie;
                Err("Akun yang disetujui di browser berbeda dari akun desktop aktif.".into())
            }
            Err(error) => {
                self.cookie = prior_cookie;
                Err(error)
            }
        }
    }

    /// Starts the server's explicit system-browser approval flow with PKCE and a one-use
    /// loopback callback. No browser cookie or credential is copied into the desktop.
    pub fn google_sign_in(&mut self) -> Result<AuthSession, String> {
        self.run_browser_flow(None)
    }

    /// Google account-link flow bound to the existing desktop user. A mismatched browser
    /// approval never replaces the desktop cookie or changes the visible desktop account.
    pub fn google_link(&mut self, expected_user_id: &str) -> Result<AuthSession, String> {
        if expected_user_id.is_empty() || self.current_session()?.user_id != expected_user_id {
            return Err("Sesi desktop berubah. Masuk kembali sebelum menautkan Google.".into());
        }
        self.run_browser_flow(Some(expected_user_id))
    }

    fn run_browser_flow(&mut self, expected_user_id: Option<&str>) -> Result<AuthSession, String> {
        let listener = TcpListener::bind("127.0.0.1:0")
            .map_err(|_| "Tidak dapat membuka callback lokal untuk Google.".to_string())?;
        listener
            .set_nonblocking(true)
            .map_err(|_| "Tidak dapat menyiapkan callback lokal.".to_string())?;
        let port = listener
            .local_addr()
            .map_err(|_| "Tidak dapat membaca callback lokal.".to_string())?
            .port();
        let redirect_uri = format!("http://127.0.0.1:{port}/callback");
        let verifier = random_b64url(32)?;
        let state = random_b64url(32)?;
        let challenge = URL_SAFE_NO_PAD
            .encode(ring::digest::digest(&ring::digest::SHA256, verifier.as_bytes()).as_ref());
        let mut connect = reqwest::Url::parse(&format!("{}/native/connect", self.base_url))
            .map_err(|_| "Alamat layanan akun tidak valid.".to_string())?;
        let intent = if expected_user_id.is_some() {
            "link"
        } else {
            "sign-in"
        };
        {
            let mut query = connect.query_pairs_mut();
            query
                .append_pair("redirect_uri", &redirect_uri)
                .append_pair("state", &state)
                .append_pair("code_challenge", &challenge)
                .append_pair("intent", intent);
            if let Some(user_id) = expected_user_id {
                query.append_pair("expected_user_id", user_id);
            }
        }
        webbrowser::open(connect.as_str())
            .map_err(|_| "Tidak dapat membuka browser sistem.".to_string())?;
        let deadline = std::time::Instant::now() + Duration::from_secs(360);
        let (mut stream, code) = wait_for_loopback_callback(&listener, port, &state, deadline)?;
        let result = self.exchange_browser_code_for(
            &code,
            &verifier,
            &redirect_uri,
            expected_user_id,
            Some(intent),
        );
        let _ = reply_callback(&mut stream, result.is_ok());
        result
    }

    fn current_session(&self) -> Result<AuthSession, String> {
        let response = self
            .request("GET", "/api/v1/auth/me")
            .send()
            .map_err(|_| "Tidak dapat memeriksa sesi akun.".to_string())?;
        if !response.status().is_success() {
            return Err(api_error(response));
        }
        let user = response
            .json::<MeResponse>()
            .map_err(|_| "Respons sesi akun tidak valid.".to_string())?
            .user;
        Ok(AuthSession {
            user_id: user.id,
            name: user.name,
            email: user.email,
        })
    }

    fn bootstrap_profile(&self) -> Result<MeUser, String> {
        #[derive(Deserialize)]
        struct Bootstrap {
            user: Option<MeUser>,
        }
        let response = self
            .request("GET", "/api/v1/bootstrap")
            .send()
            .map_err(|_| "Tidak dapat memeriksa profil akun.".to_string())?;
        if !response.status().is_success() {
            return Err(api_error(response));
        }
        response
            .json::<Bootstrap>()
            .map_err(|_| "Respons profil akun tidak valid.".to_string())?
            .user
            .filter(|user| !user.id.is_empty() && !user.email.is_empty())
            .ok_or_else(|| "Respons profil akun tidak lengkap.".to_string())
    }

    fn request(&self, method: &str, path: &str) -> RequestBuilder {
        let mut headers = HeaderMap::new();
        headers.insert(ACCEPT, HeaderValue::from_static("application/json"));
        headers.insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
        if let Ok(origin) = HeaderValue::from_str(&self.base_url) {
            headers.insert(ORIGIN, origin);
        }
        if let Some(cookie) = &self.cookie {
            if let Ok(value) = HeaderValue::from_str(cookie) {
                headers.insert(COOKIE, value);
            }
        }
        let builder = self
            .client
            .request(
                method.parse().expect("static HTTP method"),
                format!("{}{}", self.base_url, path),
            )
            .headers(headers);
        if method == "POST" || method == "PUT" {
            builder.header(CONTENT_TYPE, "application/json")
        } else {
            builder
        }
    }

    fn capture_cookies(&self, response: &Response) -> Option<String> {
        let mut parts = Vec::new();
        for value in response.headers().get_all(reqwest::header::SET_COOKIE) {
            if let Ok(raw) = value.to_str() {
                if let Some(pair) = raw.split(';').next() {
                    let Some((name, value)) = pair.trim().split_once('=') else {
                        continue;
                    };
                    if matches!(
                        name,
                        "fintrack.session_token"
                            | "__Secure-fintrack.session_token"
                            | "fintrack_session"
                    ) && !value.is_empty()
                    {
                        parts.push(pair.trim().to_string());
                    }
                }
            }
        }
        (!parts.is_empty()).then(|| parts.join("; "))
    }

    fn persist_cookie(&self) -> Result<(), String> {
        if let Some(value) = self.cookie.as_deref() {
            save_cookie(&self.base_url, value)?;
        }
        Ok(())
    }
    fn revoke_current_cookie(&self) {
        let _ = self.request("POST", "/api/v1/auth/logout").send();
    }
    fn clear_session(&mut self) -> Result<(), String> {
        self.cookie = None;
        delete_cookie(&self.base_url)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread;

    fn request_text(stream: &mut std::net::TcpStream) -> String {
        let mut bytes = Vec::new();
        let mut one = [0u8; 1];
        while stream.read_exact(&mut one).is_ok() {
            bytes.push(one[0]);
            if bytes.ends_with(b"\r\n\r\n") {
                break;
            }
            if bytes.len() > 16_384 {
                break;
            }
        }
        String::from_utf8_lossy(&bytes).into_owned()
    }

    fn serve(listener: TcpListener, replies: Vec<(String, String)>) -> thread::JoinHandle<()> {
        thread::spawn(move || {
            for (expected, response) in replies {
                let (mut stream, _) = listener.accept().unwrap();
                let request = request_text(&mut stream);
                assert!(
                    request.starts_with(&expected),
                    "unexpected mock request path"
                );
                stream.write_all(response.as_bytes()).unwrap();
            }
        })
    }

    fn response(status: &str, headers: &str, body: &str) -> String {
        format!(
            "HTTP/1.1 {status}\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
            body.len()
        )
    }

    #[test]
    fn local_login_captures_and_reuses_session_cookie() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        let server = thread::spawn(move || {
            let (mut first, _) = listener.accept().unwrap();
            let login = request_text(&mut first);
            assert!(login.starts_with("POST /api/v1/auth/login "));
            assert!(!login.to_ascii_lowercase().contains("cookie:"));
            first.write_all(b"HTTP/1.1 200 OK\r\nSet-Cookie: fintrack_session=opaque-local; Path=/; HttpOnly\r\nContent-Length: 11\r\nConnection: close\r\n\r\n{\"ok\":true}").unwrap();
            let (mut second, _) = listener.accept().unwrap();
            let me = request_text(&mut second);
            assert!(me.starts_with("GET /api/v1/auth/me "));
            assert!(me
                .to_ascii_lowercase()
                .contains("cookie: fintrack_session=opaque-local"));
            second.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 28\r\nConnection: close\r\n\r\n{\"user\":{\"id\":\"user-local\"}}").unwrap();
            let (mut third, _) = listener.accept().unwrap();
            let bootstrap = request_text(&mut third);
            assert!(bootstrap.starts_with("GET /api/v1/bootstrap "));
            assert!(bootstrap
                .to_ascii_lowercase()
                .contains("cookie: fintrack_session=opaque-local"));
            let body =
                r#"{"user":{"id":"user-local","name":"Safe Name","email":"safe@example.invalid"}}"#;
            third
                .write_all(
                    response("200 OK", "Content-Type: application/json\r\n", body).as_bytes(),
                )
                .unwrap();
        });
        let mut client = AuthClient::new(origin).unwrap();
        let session = client
            .login("safe@example.invalid", "mock-password")
            .unwrap();
        assert_eq!(session.user_id, "user-local");
        assert_eq!(session.email, "safe@example.invalid");
        server.join().unwrap();
    }

    #[test]
    fn local_timeout_is_bounded_and_has_no_network_dependency() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let _ = request_text(&mut stream);
            thread::sleep(Duration::from_millis(250));
        });
        let client = AuthClient::with_timeout(origin, Duration::from_millis(60)).unwrap();
        let started = std::time::Instant::now();
        assert!(client
            .request_password_reset("safe@example.invalid")
            .is_err());
        assert!(started.elapsed() < Duration::from_secs(2));
        server.join().unwrap();
    }

    #[test]
    fn rejects_cleartext_non_loopback_origins() {
        assert!(normalize_origin("http://fintrack.invalid").is_err());
        assert_eq!(
            normalize_origin("http://127.0.0.1:31415").unwrap(),
            "http://127.0.0.1:31415"
        );
    }

    #[test]
    fn register_and_password_reset_routes_are_mockable_offline() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        let server = serve(
            listener,
            vec![
                (
                    "POST /api/v1/auth/register ".into(),
                    response("202 Accepted", "", "{\"ok\":true}"),
                ),
                (
                    "POST /api/v1/auth/password-reset/request ".into(),
                    response("200 OK", "", "{\"message\":\"sent\"}"),
                ),
                (
                    "POST /api/v1/auth/password-reset/verify ".into(),
                    response(
                        "200 OK",
                        "Content-Type: application/json\r\n",
                        "{\"token\":\"one-time-token\"}",
                    ),
                ),
                (
                    "POST /api/v1/auth/password-reset/reset ".into(),
                    response("200 OK", "", "{\"ok\":true}"),
                ),
            ],
        );
        let mut client = AuthClient::new(origin).unwrap();
        client
            .register("Safe Name", "safe@example.invalid", "mock-password")
            .unwrap();
        client
            .request_password_reset("safe@example.invalid")
            .unwrap();
        let token = client
            .verify_password_reset("safe@example.invalid", "123456")
            .unwrap();
        assert_eq!(token, "one-time-token");
        client
            .reset_password("safe@example.invalid", &token, "another-mock-password")
            .unwrap();
        server.join().unwrap();
    }

    #[test]
    fn sync_conflict_is_returned_without_overwriting_local_data() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        let data = r##"{"name":"Cloud","wallets":[{"id":"cash","name":"Tunai","type":"cash","openingBalance":0,"color":"#10b981","archived":false}],"entries":[],"budgets":[],"recurring":[]}"##;
        let replies = vec![
            (
                "GET /api/v1/data ".into(),
                response(
                    "200 OK",
                    "Content-Type: application/json\r\n",
                    &format!("{{\"data\":{data},\"version\":\"7\"}}"),
                ),
            ),
            (
                "PUT /api/v1/data ".into(),
                response(
                    "409 Conflict",
                    "Content-Type: application/json\r\n",
                    "{\"error\":\"conflict\",\"version\":\"8\"}",
                ),
            ),
        ];
        let server = serve(listener, replies);
        let mut client = AuthClient::new(origin).unwrap();
        client.cookie = Some("fintrack_session=mock".into());
        let snapshot = client.fetch_data().unwrap();
        assert_eq!(snapshot.version, "7");
        assert_eq!(snapshot.data.name, "Cloud");
        let local = crate::storage::initial_data();
        assert!(client
            .put_data("user-id", "7", &local)
            .unwrap_err()
            .contains("conflict"));
        server.join().unwrap();
    }

    #[test]
    fn browser_exchange_rejects_wrong_account_and_revokes_candidate_cookie() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        let server = serve(listener, vec![
            ("POST /api/v1/auth/native/browser/exchange ".into(), response("200 OK", "Set-Cookie: fintrack_session=candidate; Path=/; HttpOnly\r\nContent-Type: application/json\r\n", "{\"intent\":\"link\"}")),
            ("GET /api/v1/auth/me ".into(), response("200 OK", "Content-Type: application/json\r\n", "{\"user\":{\"id\":\"other-account\"}}")),
            ("POST /api/v1/auth/logout ".into(), response("200 OK", "", "{\"ok\":true}")),
        ]);
        let mut client = AuthClient::new(origin).unwrap();
        let prior = "fintrack_session=prior".to_string();
        client.cookie = Some(prior.clone());
        let result = client.exchange_browser_code_for(
            "mock-code",
            &"v".repeat(43),
            "http://127.0.0.1:43127/callback",
            Some("expected-account"),
            Some("link"),
        );
        assert!(result.is_err());
        assert_eq!(client.cookie.as_deref(), Some(prior.as_str()));
        server.join().unwrap();
    }

    #[test]
    fn browser_exchange_rejects_wrong_intent_and_restores_prior_cookie() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        let server = serve(
            listener,
            vec![
                (
                    "POST /api/v1/auth/native/browser/exchange ".into(),
                    response(
                        "200 OK",
                        "Set-Cookie: fintrack_session=candidate; Path=/; HttpOnly\r\nContent-Type: application/json\r\n",
                        "{\"intent\":\"sign-in\"}",
                    ),
                ),
                (
                    "POST /api/v1/auth/logout ".into(),
                    response("200 OK", "", "{\"ok\":true}"),
                ),
            ],
        );
        let mut client = AuthClient::new(origin).unwrap();
        client.cookie = Some("fintrack_session=prior".into());
        let result = client.exchange_browser_code_for(
            "mock-code",
            &"v".repeat(43),
            "http://127.0.0.1:43127/callback",
            None,
            Some("link"),
        );
        assert!(result.is_err());
        assert_eq!(client.cookie.as_deref(), Some("fintrack_session=prior"));
        server.join().unwrap();
    }

    #[test]
    fn login_rejects_profile_email_mismatch_and_clears_candidate_session() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        let server = serve(
            listener,
            vec![
                (
                    "POST /api/v1/auth/login ".into(),
                    response(
                        "200 OK",
                        "Set-Cookie: fintrack_session=candidate; Path=/; HttpOnly\r\n",
                        "{\"ok\":true}",
                    ),
                ),
                (
                    "GET /api/v1/auth/me ".into(),
                    response(
                        "200 OK",
                        "Content-Type: application/json\r\n",
                        "{\"user\":{\"id\":\"user-local\"}}",
                    ),
                ),
                (
                    "GET /api/v1/bootstrap ".into(),
                    response(
                        "200 OK",
                        "Content-Type: application/json\r\n",
                        "{\"user\":{\"id\":\"user-local\",\"name\":\"Other\",\"email\":\"other@example.invalid\"}}",
                    ),
                ),
            ],
        );
        let mut client = AuthClient::new(origin).unwrap();
        assert!(client
            .login("safe@example.invalid", "mock-password")
            .is_err());
        assert!(client.cookie.is_none());
        server.join().unwrap();
    }

    #[test]
    fn malformed_success_response_is_rejected() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        let server = serve(
            listener,
            vec![(
                "POST /api/v1/auth/password-reset/verify ".into(),
                response("200 OK", "Content-Type: application/json\r\n", "not-json"),
            )],
        );
        let client = AuthClient::new(origin).unwrap();
        assert!(client
            .verify_password_reset("safe@example.invalid", "123456")
            .is_err());
        server.join().unwrap();
    }

    #[test]
    fn dpapi_plaintext_record_is_bound_to_origin_and_rejects_newlines() {
        assert_eq!(
            parse_sealed_record(
                "https://fintrack.invalid",
                "https://fintrack.invalid\nfintrack_session=opaque"
            ),
            Some("fintrack_session=opaque".into())
        );
        assert_eq!(
            parse_sealed_record(
                "https://other.invalid",
                "https://fintrack.invalid\nfintrack_session=opaque"
            ),
            None
        );
        assert_eq!(
            parse_sealed_record(
                "https://fintrack.invalid",
                "https://fintrack.invalid\nfintrack_session=opaque\r\nInjected: yes"
            ),
            None
        );
    }

    #[test]
    fn logout_clears_local_cookie_even_when_server_is_unreachable() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        drop(listener);
        let mut client = AuthClient::with_timeout(origin, Duration::from_millis(80)).unwrap();
        client.cookie = Some("fintrack_session=opaque".into());
        assert!(client.logout().is_err());
        assert!(client.cookie.is_none());
    }

    #[test]
    fn cookie_capture_accepts_only_exact_session_cookie_names() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let origin = format!("http://{}", listener.local_addr().unwrap());
        let server = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let _ = request_text(&mut stream);
            stream.write_all(b"HTTP/1.1 200 OK\r\nSet-Cookie: not_fintrack.session_token=wrong; Path=/\r\nSet-Cookie: __Secure-fintrack.session_token=secure-value; Path=/\r\nSet-Cookie: fintrack_session=legacy-value; Path=/\r\nSet-Cookie: fintrack.session_token=; Path=/\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").unwrap();
        });
        let client = AuthClient::new(origin).unwrap();
        let response = client.request("GET", "/cookie-test").send().unwrap();
        assert_eq!(
            client.capture_cookies(&response).as_deref(),
            Some("__Secure-fintrack.session_token=secure-value; fintrack_session=legacy-value")
        );
        server.join().unwrap();
    }

    #[test]
    fn wrong_state_and_duplicate_callback_params_do_not_complete_flow() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let port = listener.local_addr().unwrap().port();
        let worker = thread::spawn(move || {
            wait_for_loopback_callback(
                &listener,
                port,
                "expected-state",
                std::time::Instant::now() + Duration::from_secs(2),
            )
            .unwrap()
            .1
        });
        let mut wrong = TcpStream::connect(("127.0.0.1", port)).unwrap();
        write!(wrong, "GET /callback?code=one&state=wrong HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n").unwrap();
        let mut response = String::new();
        wrong.read_to_string(&mut response).unwrap();
        assert!(response.starts_with("HTTP/1.1 400"));
        let mut duplicate = TcpStream::connect(("127.0.0.1", port)).unwrap();
        write!(duplicate, "GET /callback?code=one&state=expected-state&state=expected-state HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n").unwrap();
        let mut response = String::new();
        duplicate.read_to_string(&mut response).unwrap();
        assert!(response.starts_with("HTTP/1.1 400"));
        let mut valid = TcpStream::connect(("127.0.0.1", port)).unwrap();
        write!(valid, "GET /callback?code=good&state=expected-state HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n").unwrap();
        assert_eq!(worker.join().unwrap(), "good");
    }

    #[test]
    fn loopback_callback_wait_uses_absolute_timeout() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        let port = listener.local_addr().unwrap().port();
        let start = std::time::Instant::now();
        assert!(wait_for_loopback_callback(
            &listener,
            port,
            "state",
            start + Duration::from_millis(60)
        )
        .is_err());
        assert!(start.elapsed() < Duration::from_millis(250));
    }
}

fn normalize_origin(value: &str) -> Result<String, String> {
    if value.len() > 512 {
        return Err("Alamat layanan akun terlalu panjang.".to_string());
    }
    let parsed =
        reqwest::Url::parse(value).map_err(|_| "Alamat layanan akun tidak valid.".to_string())?;
    let allowed = parsed.scheme() == "https"
        || (parsed.scheme() == "http"
            && matches!(parsed.host_str(), Some("localhost" | "127.0.0.1")));
    if !allowed
        || parsed.host_str().is_none()
        || parsed.path() != "/"
        || parsed.query().is_some()
        || parsed.fragment().is_some()
        || parsed.username() != ""
        || parsed.password().is_some()
    {
        return Err("Layanan akun harus memakai HTTPS atau localhost.".to_string());
    }
    Ok(parsed
        .origin()
        .ascii_serialization()
        .trim_end_matches('/')
        .to_string())
}

fn random_b64url(bytes: usize) -> Result<String, String> {
    let mut value = vec![0u8; bytes];
    getrandom::getrandom(&mut value)
        .map_err(|_| "Generator kunci aman tidak tersedia.".to_string())?;
    Ok(URL_SAFE_NO_PAD.encode(value))
}

fn valid_loopback_uri(value: &str) -> bool {
    reqwest::Url::parse(value).ok().is_some_and(|url| {
        url.scheme() == "http"
            && url.host_str() == Some("127.0.0.1")
            && url.port().is_some()
            && url.path() == "/callback"
            && url.query().is_none()
            && url.fragment().is_none()
    })
}

fn wait_for_loopback_callback(
    listener: &TcpListener,
    port: u16,
    expected_state: &str,
    deadline: std::time::Instant,
) -> Result<(TcpStream, String), String> {
    loop {
        match listener.accept() {
            Ok((mut stream, _)) => {
                let remaining = deadline.saturating_duration_since(std::time::Instant::now());
                let attempt =
                    read_loopback_request(&mut stream, port, remaining.min(Duration::from_secs(3)))
                        .and_then(|request| parse_callback_request(&request));
                match attempt {
                    Ok((code, returned_state))
                        if constant_time_eq(
                            expected_state.as_bytes(),
                            returned_state.as_bytes(),
                        ) =>
                    {
                        return Ok((stream, code))
                    }
                    _ => {
                        let _ = reply_callback(&mut stream, false);
                    }
                }
            }
            Err(error)
                if error.kind() == std::io::ErrorKind::WouldBlock
                    && std::time::Instant::now() < deadline =>
            {
                std::thread::sleep(Duration::from_millis(50))
            }
            Err(_) => return Err("Google belum menyelesaikan izin desktop.".into()),
        }
    }
}

fn read_loopback_request(
    stream: &mut TcpStream,
    expected_port: u16,
    timeout: Duration,
) -> Result<String, String> {
    stream
        .set_read_timeout(Some(timeout.max(Duration::from_millis(1))))
        .map_err(|_| "Callback lokal tidak valid.".to_string())?;
    let mut data = Vec::with_capacity(1024);
    let mut one = [0u8; 1];
    while data.len() < 8192 && stream.read_exact(&mut one).is_ok() {
        data.push(one[0]);
        if data.ends_with(b"\r\n\r\n") {
            break;
        }
    }
    let request = String::from_utf8(data).map_err(|_| "Callback lokal tidak valid.".to_string())?;
    let host = request
        .lines()
        .find_map(|line| {
            line.strip_prefix("Host: ")
                .or_else(|| line.strip_prefix("host: "))
        })
        .map(str::trim);
    if host != Some(&format!("127.0.0.1:{expected_port}")) {
        return Err("Callback Host tidak cocok.".into());
    }
    Ok(request)
}

fn parse_callback_request(request: &str) -> Result<(String, String), String> {
    let line = request
        .lines()
        .next()
        .ok_or("Callback lokal tidak valid.")?;
    let path = line
        .strip_prefix("GET ")
        .and_then(|v| v.split_once(' ').map(|(path, _)| path))
        .ok_or("Callback lokal tidak valid.")?;
    let url = reqwest::Url::parse(&format!("http://127.0.0.1{path}"))
        .map_err(|_| "Callback lokal tidak valid.")?;
    if url.path() != "/callback" {
        return Err("Callback lokal tidak valid.".into());
    }
    let mut code = None;
    let mut state = None;
    for (key, value) in url.query_pairs() {
        match key.as_ref() {
            "code" if code.is_none() => code = Some(value.into_owned()),
            "state" if state.is_none() => state = Some(value.into_owned()),
            "code" | "state" => return Err("Callback mengandung parameter duplikat.".into()),
            _ => {}
        }
    }
    Ok((
        code.filter(|s| !s.is_empty() && s.len() <= 512)
            .ok_or("Kode Google tidak valid.")?,
        state
            .filter(|s| !s.is_empty() && s.len() <= 128)
            .ok_or("State Google tidak valid.")?,
    ))
}

fn reply_callback(stream: &mut TcpStream, success: bool) -> Result<(), String> {
    let (status, body) = if success {
        (
            "200 OK",
            "Desktop FinTrack terhubung. Anda dapat menutup tab ini.",
        )
    } else {
        (
            "400 Bad Request",
            "Izin desktop tidak cocok. Tutup tab ini dan coba lagi.",
        )
    };
    let response = format!("HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}", body.len());
    stream
        .write_all(response.as_bytes())
        .map_err(|_| "Tidak dapat menyelesaikan callback browser.".to_string())
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    let max = a.len().max(b.len());
    let mut diff = (a.len() ^ b.len()) as u8;
    for i in 0..max {
        diff |= a.get(i).copied().unwrap_or(0) ^ b.get(i).copied().unwrap_or(0);
    }
    diff == 0
}

fn api_error(response: Response) -> String {
    let status = response.status();
    let message = response
        .json::<ApiError>()
        .ok()
        .and_then(|e| e.error)
        .filter(|s| !s.trim().is_empty());
    message.unwrap_or_else(|| match status.as_u16() {
        401 => "Sesi tidak valid. Masuk kembali.".into(),
        409 => "Data akun berubah di perangkat lain.".into(),
        429 => "Terlalu banyak percobaan. Coba lagi nanti.".into(),
        503 => "Layanan akun sementara tidak tersedia.".into(),
        _ => "Permintaan akun tidak dapat diproses.".into(),
    })
}

fn cookie_path(origin: &str) -> Option<PathBuf> {
    let tag = origin
        .as_bytes()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<String>();
    dirs::data_dir().map(|p| {
        p.join("FinTrack")
            .join("account")
            .join(tag)
            .join(COOKIE_FILE)
    })
}

#[cfg(any(windows, test))]
fn parse_sealed_record(origin: &str, value: &str) -> Option<String> {
    let (stored_origin, cookie) = value.split_once('\n')?;
    if stored_origin != origin
        || cookie.is_empty()
        || cookie.len() > 8192
        || cookie.bytes().any(|b| b == b'\r' || b == b'\n')
    {
        return None;
    }
    Some(cookie.to_string())
}

#[cfg(windows)]
fn save_cookie(origin: &str, value: &str) -> Result<(), String> {
    use std::ffi::c_void;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    let path = cookie_path(origin).ok_or("No account storage directory")?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|_| "Cannot create account storage")?;
    }
    let sealed = format!("{origin}\n{value}");
    let mut input = CRYPT_INTEGER_BLOB {
        cbData: sealed.len() as u32,
        pbData: sealed.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };
    let ok = unsafe {
        CryptProtectData(
            &mut input,
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if ok == 0 {
        return Err("Windows session protection failed".into());
    }
    let bytes =
        unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec() };
    unsafe {
        windows_sys::Win32::Foundation::LocalFree(output.pbData as *mut c_void);
    }
    let temp = path.with_extension(format!("dpapi-{}.tmp", std::process::id()));
    {
        use std::io::Write;
        let mut file = std::fs::OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .open(&temp)
            .map_err(|_| "Cannot save protected session")?;
        file.write_all(&bytes)
            .and_then(|_| file.sync_all())
            .map_err(|_| "Cannot save protected session")?;
    }
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{
        MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
    };
    let from: Vec<u16> = temp.as_os_str().encode_wide().chain(Some(0)).collect();
    let to: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let installed = unsafe {
        MoveFileExW(
            from.as_ptr(),
            to.as_ptr(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    };
    if installed == 0 {
        let _ = std::fs::remove_file(&temp);
        return Err("Cannot install protected session".into());
    }
    Ok(())
}

#[cfg(windows)]
fn load_cookie(origin: &str) -> Option<String> {
    use std::ffi::c_void;
    use windows_sys::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };
    let bytes = std::fs::read(cookie_path(origin)?).ok()?;
    let mut input = CRYPT_INTEGER_BLOB {
        cbData: bytes.len() as u32,
        pbData: bytes.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };
    let ok = unsafe {
        CryptUnprotectData(
            &mut input,
            std::ptr::null_mut(),
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if ok == 0 {
        return None;
    }
    let value = unsafe {
        String::from_utf8_lossy(std::slice::from_raw_parts(
            output.pbData,
            output.cbData as usize,
        ))
        .into_owned()
    };
    unsafe {
        windows_sys::Win32::Foundation::LocalFree(output.pbData as *mut c_void);
    }
    parse_sealed_record(origin, &value)
}

#[cfg(not(windows))]
fn save_cookie(_origin: &str, _value: &str) -> Result<(), String> {
    Ok(())
}
#[cfg(not(windows))]
fn load_cookie(_origin: &str) -> Option<String> {
    None
}

fn delete_cookie(origin: &str) -> Result<(), String> {
    if let Some(path) = cookie_path(origin) {
        match std::fs::remove_file(path) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(_) => Err("Cannot remove account session".into()),
        }
    } else {
        Ok(())
    }
}
