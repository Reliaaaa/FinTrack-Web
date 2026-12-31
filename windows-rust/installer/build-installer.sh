#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 3 ]]; then
  echo "Usage: $0 <fintrack.exe> <THIRD-PARTY-NOTICES.zip> <output.exe>" >&2
  exit 2
fi

input_exe=$(realpath "$1")
notices_zip=$(realpath "$2")
output_exe=$(realpath -m "$3")
script_dir=$(cd -- "$(dirname -- "$0")" && pwd)
script="$script_dir/FinTrack-Setup-1.0.1-rc.2.nsi"

[[ -f "$input_exe" && -f "$notices_zip" ]] || { echo "Input files must exist" >&2; exit 1; }
actual_sha=$(sha256sum "$input_exe" | cut -d ' ' -f 1)
expected_sha=73bd31278b5c6c2ae3ee85210096cc7ed00b0f1d5a46e48624893960753d74d4
[[ "$actual_sha" == "$expected_sha" ]] || { echo "Unexpected fintrack.exe SHA-256: $actual_sha" >&2; exit 1; }

command -v makensis >/dev/null || { echo "makensis is required" >&2; exit 1; }
build_dir=$(mktemp -d)
trap 'rm -rf "$build_dir"' EXIT
cp "$script" "$build_dir/installer.nsi"
(
  cd "$build_dir"
  makensis -V3 "-DINPUT_EXE=$input_exe" "-DNOTICES_ZIP=$notices_zip" installer.nsi
)
mkdir -p "$(dirname -- "$output_exe")"
cp "$build_dir/FinTrack-Setup-1.0.1-rc.2-x64.exe" "$output_exe"
sha256sum "$output_exe"
