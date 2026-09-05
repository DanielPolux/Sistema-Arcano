param([string]$BackupFile)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$installRoot = Split-Path -Parent $PSScriptRoot
if (-not $BackupFile) {
  $dialog = New-Object System.Windows.Forms.OpenFileDialog
  $dialog.Title = 'Seleccionar respaldo de Sistema Arcano'
  $dialog.Filter = 'Respaldos de Arcano (*.dump)|*.dump'
  if ($dialog.ShowDialog() -ne 'OK') { exit 0 }
  $BackupFile = $dialog.FileName
}
$answer = [System.Windows.Forms.MessageBox]::Show('Se cerrará el sistema y se recuperarán los datos del respaldo seleccionado. Se conservará una copia de los datos actuales. Usa únicamente respaldos de confianza. ¿Continuar?', 'Restaurar Sistema Arcano', 'YesNo', 'Warning')
if ($answer -ne 'Yes') { exit 0 }
try {
  $result = & (Join-Path $installRoot 'node\node.exe') (Join-Path $PSScriptRoot 'maintenance.cjs') restore $BackupFile 2>&1
  if ($LASTEXITCODE -ne 0) { throw ($result -join "`n") }
  [System.Windows.Forms.MessageBox]::Show('Restauración completada. Ingresa con las credenciales guardadas en el respaldo.', 'Sistema Arcano') | Out-Null
} catch {
  [System.Windows.Forms.MessageBox]::Show("La restauración no se completó. Los datos originales se conservaron. Contacta a soporte.`n$($_.Exception.Message)", 'Sistema Arcano') | Out-Null
} finally { & (Join-Path $PSScriptRoot 'launch.ps1') }
