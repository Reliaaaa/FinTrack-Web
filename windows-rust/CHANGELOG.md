# Changelog

# 1.0.1-rc.3

- Revoke an unpersisted browser-exchange cookie if the exchange response is malformed or unsuccessful, and reject empty account identities.
- Retry queued account sync after transient network failures with a delay; a 409 still waits for explicit user action.
- Show the Google provider status returned by the Web account settings endpoint.
- Clarified Google account-link browser requirements and updated the production browser-exchange contract reference.
- Updated the Windows version text and build batch filenames.

# 1.0.1-rc.2

- Added an opt-in FinTrack Web spot gold quote refresh with XAU/USD and USD/IDR validation, delayed quote feedback, and fill-only-missing behavior that preserves manual per-wallet quotes.
- Added an isolated Windows DPAPI session restart test that reads a synthetic protected cookie from a child test process.
- Improved sign-in and settings feedback when the account service or spot quote is unavailable; saved gold estimates remain available.
- Updated the Windows app version text and build batch filenames.

## 1.0.1-rc.1 — Internal validation candidate

- Restored account-first startup, saved-session resume, email registration/login, OTP password reset, Google browser sign-in/link, and explicit local demo mode.
- Bound resumed sessions to refreshed bootstrap identity and kept account finance stores separate from the local demo store.
- Added account photo and password settings, automatic queued sync after saved edits/reconnect, and a stop on 409 until the user retries or restores cloud data.
- Added a read-only HTTPS stable release tag check for `windows-rust-vX.Y.Z`; it does not download or install updates.
- Added bounded profile image validation, synthetic account/API/UI tests, a disposable Windows DPAPI/window validation script, and Slint attribution.

## 1.0.0 — Initial public preview

- Added the native Rust and Slint Windows desktop preview.
- Started in an isolated local demo database with sample data.
- Reused the same `app.fintrack.codex.demo.v4` demo database as the prior Codex local v4 preview; Tauri and account stores remained separate.
- Disabled account login, Google OAuth, cloud synchronization, and cloud restore in that preview.
- Added Slint's AboutSlint attribution widget to Settings.
