# FinTrack Windows 1.0.1-rc.1

Internal validation candidate for the Rust and Slint Windows desktop app. It uses the account service configured in `src/auth.rs`; account sessions are protected with Windows DPAPI and stored separately from finance data. On startup, FinTrack checks a saved session before opening account data. If there is no valid account session, the sign-in screen offers account registration, email sign-in, password reset by OTP, Google sign-in, and explicit local demo mode.

The demo store is local to the device and opens only after the user chooses **Buka demo**. Account data is kept in a separate per-account SQLite database. Finance edits are queued for cloud sync after each local save and after reconnect when a prior cloud base exists. A 409 conflict stops automatic retries for that account until the user explicitly retries or restores the cloud copy; local data remains intact until an explicit restore confirmation. Google uses the system browser with a one-use loopback callback and PKCE.

The Settings page includes Slint's `AboutSlint` widget and a read-only HTTPS check for the newest `windows-rust-vX.Y.Z` stable release tag. It ignores prereleases, drafts, and other app channels. The update check uses HTTPS and never downloads or installs an update.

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

The native client uses the account and data routes present in the read-only production reference at `/workspace/v4/web-ref` commit `1c04b66866b4a417bdf2bf79bfaafd6c2b4d2e05`. The auth client only stores the session cookie names returned by the service, validates `/api/v1/auth/me` against `/api/v1/bootstrap` when resuming, and keeps the cookie bound to the configured origin. Native Google browser exchange routes are supplied by the existing backend overlay and must be available in the target service for that flow.

## Slint attribution

[![Made with Slint](https://raw.githubusercontent.com/slint-ui/slint/master/logo/MadeWithSlint-logo-whitebg.png)](https://slint.dev/)
