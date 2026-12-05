$ErrorActionPreference = 'Stop'
$release = 'apps/native/src-tauri/target/release'
$installer = (Get-ChildItem "$release/bundle/nsis/*-setup.exe" | Select-Object -First 1).FullName
$install = Join-Path $env:RUNNER_TEMP 'FinTrack-Windows-Smoke'
$setup = Start-Process $installer -ArgumentList "/S /D=$install" -PassThru -Wait
if ($setup.ExitCode -ne 0) { throw "FinTrack installation failed with exit code $($setup.ExitCode)." }

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$finder = [System.Windows.Automation.AutomationElement]
$condition = [System.Windows.Automation.PropertyCondition]
$root = $finder::RootElement
$descendants = [System.Windows.Automation.TreeScope]::Descendants
$children = [System.Windows.Automation.TreeScope]::Children
$app = Start-Process (Join-Path $install 'fintrack-windows.exe') -PassThru
try {
  $db = Join-Path $env:LOCALAPPDATA 'app.fintrack.windows/fintrack.sqlite3'
  $pidFilter = $condition::new($finder::ProcessIdProperty, $app.Id)
  $accountButton = $condition::new($finder::NameProperty, 'Masuk ke akun web')
  $window = $null
  $button = $null
  for ($attempt = 0; $attempt -lt 30 -and -not $button; $attempt++) {
    if ($app.HasExited) { throw 'FinTrack closed before the local window was ready.' }
    $window = $root.FindFirst($children, $pidFilter)
    if ($window) { $button = $window.FindFirst($descendants, $accountButton) }
    if (-not $button) { Start-Sleep -Seconds 1 }
  }
  if (-not $button -or -not (Test-Path $db)) { throw 'FinTrack did not open the local interface and database.' }
  foreach ($label in 'Investasi', 'Tagihan Berulang', 'Laporan & Analitik', 'Pengaturan') {
    if (-not $window.FindFirst($descendants, $condition::new($finder::NameProperty, $label))) {
      throw "The navigation item $label is missing."
    }
  }

  $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  $account = $null
  for ($attempt = 0; $attempt -lt 20 -and -not $account; $attempt++) {
    $account = $root.FindAll($children, $pidFilter) |
      Where-Object { $_.Current.Name -like 'FinTrack Windows*web*' } |
      Select-Object -First 1
    if (-not $account) { Start-Sleep -Seconds 1 }
  }
  if (-not $account) {
    $root.FindAll($children, $pidFilter) | ForEach-Object { Write-Host "Window: $($_.Current.Name)" }
    $window.FindAll($descendants, [System.Windows.Automation.Condition]::TrueCondition) |
      Where-Object { $_.Current.Name -like '*belum bisa dibuka*' } |
      ForEach-Object { Write-Host $_.Current.Name }
    throw 'FinTrack did not open the web account window.'
  }
  Write-Host 'The installed FinTrack application opened its SQLite file and web account window.'
} finally {
  if (-not $app.HasExited) { Stop-Process -Id $app.Id }
}
