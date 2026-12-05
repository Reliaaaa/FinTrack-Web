$ErrorActionPreference = 'Stop'
$release = 'apps/native/src-tauri/target/release'
$installer = (Get-ChildItem "$release/bundle/nsis/*-setup.exe" | Select-Object -First 1).FullName
$install = Join-Path $env:RUNNER_TEMP 'FinTrack-Windows-Smoke'
$setup = Start-Process $installer -ArgumentList "/S /D=$install" -PassThru -Wait
if ($setup.ExitCode -ne 0) { throw "FinTrack installation failed with exit code $($setup.ExitCode)." }

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -Name Menu -Namespace FinTrackSmoke -MemberDefinition @'
  [DllImport("user32.dll")] public static extern IntPtr GetMenu(IntPtr window);
  [DllImport("user32.dll")] public static extern IntPtr GetSubMenu(IntPtr menu, int position);
  [DllImport("user32.dll")] public static extern uint GetMenuItemID(IntPtr menu, int position);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, UIntPtr wParam, IntPtr lParam);
'@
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

  $handle = [IntPtr]$window.Current.NativeWindowHandle
  $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  $emailField = $condition::new($finder::NameProperty, 'Alamat email')
  $email = $null
  for ($attempt = 0; $attempt -lt 30 -and -not $email; $attempt++) {
    $email = $window.FindFirst($descendants, $emailField)
    if (-not $email) { Start-Sleep -Seconds 1 }
  }
  if (-not $email) { throw 'The production login did not load in the existing FinTrack window.' }
  $windows = @($root.FindAll($children, $pidFilter) |
    Where-Object { $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Window })
  if ($windows.Count -ne 1 -or $windows[0].Current.NativeWindowHandle -ne $handle.ToInt64()) {
    throw 'FinTrack opened another window when switching to the web account.'
  }

  $menu = [FinTrackSmoke.Menu]::GetMenu($handle)
  $fintrack = [FinTrackSmoke.Menu]::GetSubMenu($menu, 0)
  $localCommand = [FinTrackSmoke.Menu]::GetMenuItemID($fintrack, 0)
  if ($localCommand -in 0, [uint32]::MaxValue -or
      -not [FinTrackSmoke.Menu]::PostMessage($handle, 0x0111, [UIntPtr]$localCommand, [IntPtr]::Zero)) {
    throw 'Could not select FinTrack > Mode lokal.'
  }
  $local = $null
  for ($attempt = 0; $attempt -lt 15 -and -not $local; $attempt++) {
    $local = $window.FindFirst($descendants, $accountButton)
    if (-not $local) { Start-Sleep -Seconds 1 }
  }
  if (-not $local) { throw 'The window did not return to the local interface.' }
  Write-Host 'FinTrack switched from its SQLite interface to production login and back in one window.'
} finally {
  if (-not $app.HasExited) { Stop-Process -Id $app.Id }
}
