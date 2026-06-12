$ErrorActionPreference = "Stop"

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")

function Test-PortListening {
  param([int] $Port)

  return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Start-ServiceProcess {
  param(
    [string] $Name,
    [int] $Port,
    [string] $Command
  )

  if (Test-PortListening -Port $Port) {
    Write-Host "$Name already listening on port $Port"
    return
  }

  Start-Process powershell -WindowStyle Hidden -ArgumentList @(
    "-NoProfile",
    "-Command",
    "cd /d `"$projectRoot`"; $Command"
  ) | Out-Null

  Write-Host "$Name starting on port $Port"
}

Start-ServiceProcess -Name "API" -Port 3001 -Command "corepack pnpm --filter @xianyu/api dev"
Start-ServiceProcess -Name "Web" -Port 5173 -Command "corepack pnpm --filter @xianyu/web dev"

Start-Sleep -Seconds 3

Write-Host ""
Write-Host "Local services:"
Write-Host "Buyer:  http://127.0.0.1:5173/"
Write-Host "Admin:  http://127.0.0.1:5173/admin"
Write-Host "Health: http://127.0.0.1:3001/health"
