$ErrorActionPreference = 'Stop'
try {
  $registry = [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::LocalMachine,[Microsoft.Win32.RegistryView]::Registry64)
  $key = $registry.OpenSubKey('SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64')
  if ($key -and $key.GetValue('Installed') -eq 1 -and [version]($key.GetValue('Version').TrimStart('v')) -ge [version]'14.44.0.0') { exit 0 }
  $installer = Join-Path (Split-Path -Parent $PSScriptRoot) 'prerequisites\vc_redist.x64.exe'
  $process = Start-Process -FilePath $installer -ArgumentList '/install /passive /norestart' -Verb RunAs -WindowStyle Hidden -Wait -PassThru
  if ($process.ExitCode -eq 3010) { exit 3010 }
  if ($process.ExitCode -notin @(0,1638)) { throw 'No se pudo instalar el componente de Microsoft Visual C++.' }
  exit 0
} catch { Write-Error $_; exit 1 }
