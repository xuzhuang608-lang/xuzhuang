$ErrorActionPreference = "Continue"

function Invoke-Pnpm {
  param(
    [string[]] $PnpmArguments
  )

  if (Get-Command pnpm -ErrorAction SilentlyContinue) {
    & pnpm @PnpmArguments
    return
  }

  & corepack pnpm @PnpmArguments
}

Write-Host "== Node =="
node -v
npm -v

Write-Host "`n== pnpm =="
Invoke-Pnpm -PnpmArguments @("--version")
Invoke-Pnpm -PnpmArguments @("config", "get", "store-dir")

Write-Host "`n== Git =="
git --version

Write-Host "`n== SQLite =="
sqlite3 -version

Write-Host "`n== PostgreSQL command line =="
if (Test-Path "D:\DevTools\PostgreSQL\17\bin\psql.exe") {
  & "D:\DevTools\PostgreSQL\17\bin\psql.exe" --version
} else {
  Write-Host "psql not found"
}

Write-Host "`n== Project paths =="
Write-Host "Project: D:\Projects\xianyu-auto-delivery"
Write-Host "SQLite DB: D:\Projects\xianyu-auto-delivery\data\xianyu-dev.sqlite"
