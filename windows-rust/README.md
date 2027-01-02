# FinTrack Windows 1.0.1-rc.3

Internal validation candidate for the Rust and Slint Windows desktop app. It uses the account service configured in `src/auth.rs`; account sessions are protected with Windows DPAPI and stored separately from finance data. On startup, FinTrack checks a saved session before opening account data. If there is no valid account session, the sign-in screen offers account registration, email sign-in, password reset by OTP, Google sign-in, and explicit local demo mode.

The demo store is local to the device and opens only after the user chooses **Buka demo**. Account data is kept in a separate per-account SQLite database. Finance edits are queued for cloud sync after each local save; temporary failures retry after a short delay while the app stays open. A 409 conflict stops automatic retries for that account until the user explicitly retries or restores the cloud copy. Google uses the system browser with a one-use loopback callback and PKCE. Google linking requires the same FinTrack account in the browser and a fresh password confirmation there.

The Investments page can request the FinTrack Web `/api/v1/gold/spot` quote on demand. FinTrack validates the XAU/USD spot response and USD/IDR rate, converts USD per troy ounce to IDR per gram, and reports delayed quotes. Existing per-wallet manual quotes are preserved; the fetched quote fills only wallets without a quote. If the service is unavailable, saved estimates remain in use.

Sign-in, account sync, and spot refresh display an in-progress state while their request is active. The **Kurangi gerakan** preference turns these small progress transitions into immediate changes. Login and OTP validation errors also outline the relevant form fields in the error color. The native client uses the Web account routes and never includes a session cookie in public spot quote requests.

The Settings page shows the linked Google provider and email from `/api/v1/auth/accounts`, includes Slint's `AboutSlint` widget, and offers a read-only HTTPS check for the newest `windows-rust-vX.Y.Z` stable release tag. It ignores prereleases, drafts, and other app channels. The update check uses HTTPS and never downloads or installs an update.

## Build and validate

On Windows, use Rust stable and Visual Studio Build Tools with the C++ workload:

```powershell
cargo fmt --all -- --check
cargo clippy --release --locked --all-targets -- -D warnings
cargo test --locked
cargo build --release --locked
.\scripts\validate-windows.ps1 -Executable .\target\release\fintrack.exe -ConfirmDisposableRunner
```

Run the PowerShell validation script only in a disposable Windows runner/user and pass `-ConfirmDisposableRunner`. It uses temporary profile directories, opens the built native window with no saved session, and runs a synthetic Windows DPAPI cookie round-trip test. It does not use account credentials or contact the production account service.

`--dark` starts with the dark theme. `--help` prints command-line usage.

## Service compatibility

The native client uses the account, data, and native browser exchange routes present in the production main contract (broker PR #163). The browser start URL carries `redirect_uri`, `state`, `code_challenge`, and `intent`; the exchange posts `code`, `verifier`, and `redirectUri` to `/api/v1/auth/native/browser/exchange`. The auth client only stores session cookie names returned by the service, validates `/api/v1/auth/me` against `/api/v1/bootstrap` when resuming, and keeps the cookie bound to the configured origin.

## Slint attribution

[![Made with Slint](https://raw.githubusercontent.com/slint-ui/slint/master/logo/MadeWithSlint-logo-whitebg.png)](https://slint.dev/)
