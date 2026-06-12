$ErrorActionPreference = "Stop"

$projectRoot = "D:\Projects\xianyu-auto-delivery"
$dataDir = Join-Path $projectRoot "data"
$dbPath = Join-Path $dataDir "xianyu-dev.sqlite"

New-Item -ItemType Directory -Force -Path $dataDir | Out-Null

sqlite3 $dbPath "PRAGMA journal_mode=WAL;"
sqlite3 $dbPath "PRAGMA foreign_keys=ON;"

Write-Host "SQLite database initialized:"
Write-Host $dbPath
