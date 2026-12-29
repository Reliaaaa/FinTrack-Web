# FinTrack Rust Windows Preview 1.0.0

## Download

Download `FinTrack-Windows-x64-1.0.0.exe` from the release assets and run it on Windows x64. Rust and an installer are not required to run the executable. Download `SHA256SUMS.txt` alongside it to verify the file.

In PowerShell, check the executable hash with:

```powershell
(Get-FileHash .\FinTrack-Windows-x64-1.0.0.exe -Algorithm SHA256).Hash.ToLower()
```

It should match:

```text
53ebe5b4991f7ecef9911c648062cf26b1c945b499be36baf3278ddad2ac8a55
```

## Preview scope

This is the Rust and Slint desktop preview. It starts directly in local demo mode and reuses the same v4 demo database as the prior Codex local v4 preview: `app.fintrack.codex.demo.v4` in the platform's application data directory. The local demo store is separate from Tauri and account stores; existing account session files are left untouched.

The preview does not resume saved sessions or contact the account service. Account login, Google OAuth, cloud sync, and cloud restore are disabled. Windows runtime behavior has not been verified on a clean Windows machine; OAuth and live cloud sync are not verified. No installer or Tauri updater is included.

Local finance actions and JSON backup import/export are available. The demo database is local to the device.

## Build from source

To build the executable yourself, install Rust stable and Visual Studio Build Tools with the C++ workload, then run `build-windows.bat` from `windows-rust/`. The equivalent command is:

```bat
cargo build --release --locked
```

The `--dark` command-line option starts the demo with the dark theme.

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for the 1.0.0 preview changes. Third-party license and attribution notices are in `THIRD-PARTY-NOTICES.zip`.

## Slint attribution

The Settings page includes Slint's `AboutSlint` widget. This release page includes the official Slint attribution badge:

[![Made with Slint](https://raw.githubusercontent.com/slint-ui/slint/master/logo/MadeWithSlint-logo-whitebg.png)](https://slint.dev/)
