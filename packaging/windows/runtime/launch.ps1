param([switch]$Background, [switch]$Maintenance)
$ErrorActionPreference = 'Stop'
$installRoot = Split-Path -Parent $PSScriptRoot
$dataRoot = if ($env:ARCANO_DATA) { $env:ARCANO_DATA } else { Join-Path $env:LOCALAPPDATA 'SistemaArcano\datos' }
New-Item -ItemType Directory -Path $dataRoot -Force | Out-Null
# Database passwords, files and backups belong only to this Windows account and SYSTEM.
$accountSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls.exe $dataRoot '/inheritance:r' '/grant:r' "*${accountSid}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron proteger los datos locales.' }
$mutex = New-Object System.Threading.Mutex($false, 'Local\SistemaArcanoLauncher')
try {
  if (-not $mutex.WaitOne(30000)) { throw 'Hay otro inicio de Sistema Arcano en curso.' }
  $configFile = Join-Path $dataRoot 'config.json'
  $port = 4310
  if (Test-Path -LiteralPath $configFile) { $port = (Get-Content -Raw -LiteralPath $configFile | ConvertFrom-Json).port }
  $url = "http://127.0.0.1:$port"
  $running = $false
  try { $status = Invoke-RestMethod "$url/local/status" -TimeoutSec 2; $running = $null -ne $status.phase } catch {}
  if ($running -and $status.phase -eq 'error') {
    & (Join-Path $installRoot 'node\node.exe') (Join-Path $PSScriptRoot 'maintenance.cjs') stop | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo reiniciar el sistema. Contacta a soporte.' }
    Start-Sleep -Milliseconds 500
    $running = $false
  }
  if (-not $running) {
    Start-Process -FilePath (Join-Path $installRoot 'node\node.exe') -ArgumentList ('"' + (Join-Path $PSScriptRoot 'server.cjs') + '"') -WorkingDirectory $installRoot -WindowStyle Hidden
    for ($attempt=0; $attempt -lt 40; $attempt++) {
      Start-Sleep -Milliseconds 500
      try { $status = Invoke-RestMethod "$url/local/status" -TimeoutSec 2; if ($status.phase) { $running=$true; break } } catch {}
    }
  }
  if (-not $running) { throw "No se pudo abrir el sistema. Revisa los registros en $dataRoot." }
  if (-not $Background) { if ($Maintenance) { $url += '/mantenimiento' }; Start-Process $url }
} catch {
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'Sistema Arcano') | Out-Null
  exit 1
} finally { try { $mutex.ReleaseMutex() } catch {}; $mutex.Dispose() }
