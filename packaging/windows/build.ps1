param([switch]$SkipBuild, [switch]$SkipDependencies)
$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$buildRoot = Join-Path $repo '.build\windows'
$payload = Join-Path $buildRoot 'payload'
$toolsRoot = Join-Path $buildRoot 'tools'
$downloadRoot = Join-Path $buildRoot 'downloads'
$outputRoot = Join-Path $repo 'entrega'
New-Item -ItemType Directory -Force $buildRoot,$toolsRoot,$downloadRoot,$outputRoot | Out-Null
foreach ($item in (Get-Content (Join-Path $PSScriptRoot 'dependencies.json') -Raw | ConvertFrom-Json)) {
  $download = Join-Path $downloadRoot $item.file
  if (-not (Test-Path $download)) { Invoke-WebRequest $item.url -OutFile $download }
  if ((Get-FileHash $download -Algorithm SHA256).Hash.ToLower() -ne $item.sha256) { throw "Hash inesperado: $($item.file). Revisa la descarga; no se ejecutará." }
}
if (-not (Test-Path (Join-Path $toolsRoot 'pgsql\bin\postgres.exe'))) { Expand-Archive (Join-Path $downloadRoot 'postgresql.zip') $toolsRoot }
if (-not (Test-Path (Join-Path $toolsRoot 'node-v24.19.0-win-x64\node.exe'))) { Expand-Archive (Join-Path $downloadRoot 'node.zip') $toolsRoot }
$compiler = Join-Path $toolsRoot 'nsis\Bin\makensis.exe'
if (-not (Test-Path $compiler)) { throw 'Extrae nsis.7z en .build/windows/tools/nsis con 7-Zip antes de continuar (ver README).' }
$nodeRoot = Join-Path $toolsRoot 'node-v24.19.0-win-x64'
if ((Get-AuthenticodeSignature (Join-Path $downloadRoot 'vc_redist.x64.exe')).Status -ne 'Valid') { throw 'Firma de Microsoft no válida' }
if (-not $SkipBuild) {
  Push-Location (Join-Path $repo 'backend')
  try { & npm.cmd run build; if ($LASTEXITCODE -ne 0) { throw 'Build backend falló' } } finally { Pop-Location }
  Push-Location (Join-Path $repo 'frontend')
  try { & npm.cmd run build; if ($LASTEXITCODE -ne 0) { throw 'Build frontend falló' } } finally { Pop-Location }
}
# Only reset known staging subdirectories, never installation data or the developer database.
foreach ($name in @('backend\dist','backend\prisma','web','runtime','postgres','node','prerequisites')) {
  $target = [IO.Path]::GetFullPath((Join-Path $payload $name))
  if (-not $target.StartsWith($payload + '\',[StringComparison]::OrdinalIgnoreCase)) { throw 'Ruta fuera del staging' }
  if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
}
New-Item -ItemType Directory -Force $payload,(Join-Path $payload 'backend'),(Join-Path $payload 'node'),(Join-Path $payload 'postgres'),(Join-Path $payload 'prerequisites') | Out-Null
Copy-Item (Join-Path $repo 'backend\dist') (Join-Path $payload 'backend\dist') -Recurse
if (Test-Path (Join-Path $payload 'backend\dist\prisma')) { Remove-Item -LiteralPath (Join-Path $payload 'backend\dist\prisma') -Recurse -Force }
Copy-Item (Join-Path $repo 'backend\prisma') (Join-Path $payload 'backend\prisma') -Recurse
# Demo seeding is never shipped or run.
Remove-Item -LiteralPath (Join-Path $payload 'backend\prisma\seed.ts') -ErrorAction SilentlyContinue
Copy-Item (Join-Path $repo 'backend\package.json'),(Join-Path $repo 'backend\package-lock.json') (Join-Path $payload 'backend') -Force
if (-not $SkipDependencies) {
  Push-Location (Join-Path $payload 'backend')
  try { & npm.cmd ci --omit=dev --ignore-scripts --no-audit --no-fund; if ($LASTEXITCODE -ne 0) { throw 'Dependencias backend fallaron' } } finally { Pop-Location }
}
$prismaTarget = Join-Path $payload 'backend\node_modules\.prisma\client'
New-Item -ItemType Directory -Force $prismaTarget | Out-Null
Get-ChildItem (Join-Path $repo 'backend\node_modules\.prisma\client') -File | Where-Object { $_.Name -notlike '*.tmp*' } | Copy-Item -Destination $prismaTarget -Force
Copy-Item (Join-Path $repo 'backend\node_modules\@prisma\engines\schema-engine-windows.exe'),(Join-Path $repo 'backend\node_modules\@prisma\engines\query_engine-windows.dll.node') (Join-Path $payload 'backend\node_modules\@prisma\engines') -Force
Copy-Item (Join-Path $repo 'frontend\dist\frontend\browser') (Join-Path $payload 'web') -Recurse
Copy-Item (Join-Path $repo 'frontend\dist\frontend\3rdpartylicenses.txt') (Join-Path $payload 'web\3rdpartylicenses.txt')
Copy-Item (Join-Path $PSScriptRoot 'runtime') (Join-Path $payload 'runtime') -Recurse
# Windows PowerShell 5.1 needs a BOM to decode Spanish messages correctly.
Get-ChildItem (Join-Path $payload 'runtime') -Filter '*.ps1' | ForEach-Object { $text=[IO.File]::ReadAllText($_.FullName);[IO.File]::WriteAllText($_.FullName,$text,(New-Object Text.UTF8Encoding($true))) }
Copy-Item (Join-Path $nodeRoot 'node.exe'),(Join-Path $nodeRoot 'LICENSE') (Join-Path $payload 'node')
foreach ($dir in @('bin','lib','share')) { Copy-Item (Join-Path $toolsRoot "pgsql\$dir") (Join-Path $payload "postgres\$dir") -Recurse }
Copy-Item (Join-Path $toolsRoot 'pgsql\server_license.txt'),(Join-Path $toolsRoot 'pgsql\commandlinetools_3rd_party_licenses.txt') (Join-Path $payload 'postgres')
Copy-Item (Join-Path $downloadRoot 'vc_redist.x64.exe') (Join-Path $payload 'prerequisites')
Copy-Item (Join-Path $PSScriptRoot 'GUIA-CLIENTE.html') $payload
@{ version='1.1.0'; postgresMajor=17; builtAt=(Get-Date).ToUniversalTime().ToString('o') } | ConvertTo-Json | Set-Content (Join-Path $payload 'version.json') -Encoding UTF8
'Componentes de terceros: Node.js (node/LICENSE), PostgreSQL (postgres/server_license.txt y commandlinetools_3rd_party_licenses.txt), Angular y bibliotecas del navegador (web/3rdpartylicenses.txt), dependencias del servidor (backend/node_modules, licencias en cada paquete), Microsoft Visual C++ Redistributable (instalador original firmado). Instalador construido con NSIS: https://nsis.sourceforge.io/License' | Set-Content (Join-Path $payload 'TERCEROS.txt') -Encoding UTF8
Get-Content (Join-Path $toolsRoot 'nsis\COPYING') | Add-Content (Join-Path $payload 'TERCEROS.txt') -Encoding UTF8
# Reject accidentally copied development credentials or database dumps.
$forbidden = Get-ChildItem $payload -Recurse -File -Force | Where-Object { $_.Name -eq '.env' -or $_.Extension -eq '.dump' -or $_.Name -eq 'config.json' -and $_.DirectoryName -eq (Join-Path $payload 'runtime') }
if ($forbidden) { throw 'Se detectaron archivos privados en el paquete.' }
$outputFile = Join-Path $outputRoot 'SistemaArcano-Setup.exe'
& $compiler /V2 "/DPAYLOAD=$payload" "/DOUTPUT=$outputFile" (Join-Path $PSScriptRoot 'installer.nsi')
if ($LASTEXITCODE -ne 0) { throw 'No se pudo compilar el instalador' }
Copy-Item (Join-Path $PSScriptRoot 'GUIA-CLIENTE.html') $outputRoot -Force
$hash=(Get-FileHash $outputFile -Algorithm SHA256).Hash.ToLower()
"$hash  SistemaArcano-Setup.exe" | Set-Content (Join-Path $outputRoot 'SHA256.txt') -Encoding ASCII
Write-Output "Instalador generado: $outputFile"
