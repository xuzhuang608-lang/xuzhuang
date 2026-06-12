$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$dataDir = Join-Path $projectRoot "data"
$dbPath = Join-Path $dataDir "xianyu-dev.sqlite"
$backupDir = Join-Path $dataDir "backups"

if (!(Test-Path $dbPath)) {
  Write-Error "SQLite database not found: $dbPath"
}

if (!(Test-Path $backupDir)) {
  New-Item -ItemType Directory -Path $backupDir | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupPath = Join-Path $backupDir "xianyu-dev-$timestamp.sqlite"

Copy-Item -Path $dbPath -Destination $backupPath -Force

$latestPath = Join-Path $backupDir "xianyu-dev-latest.sqlite"
Copy-Item -Path $backupPath -Destination $latestPath -Force

Write-Host "Backup created:"
Write-Host $backupPath
Write-Host "Latest copy:"
Write-Host $latestPath
