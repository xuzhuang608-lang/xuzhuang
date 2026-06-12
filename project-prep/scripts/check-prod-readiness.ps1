$ErrorActionPreference = "Continue"

function Read-DotEnv {
  param([string] $Path)

  $result = @{}
  if (!(Test-Path $Path)) {
    return $result
  }

  foreach ($line in Get-Content -Path $Path -Encoding UTF8) {
    $trimmed = $line.Trim()
    if (!$trimmed -or $trimmed.StartsWith("#") -or !$trimmed.Contains("=")) {
      continue
    }

    $parts = $trimmed.Split("=", 2)
    $key = $parts[0].Trim()
    $value = $parts[1].Trim().Trim('"')
    $result[$key] = $value
  }

  return $result
}

function Add-Check {
  param(
    [string] $Level,
    [string] $Message
  )

  [PSCustomObject]@{
    Level = $Level
    Message = $Message
  }
}

$envPath = Join-Path (Get-Location) ".env"
$envValues = Read-DotEnv -Path $envPath
$checks = New-Object System.Collections.Generic.List[object]

if (!(Test-Path $envPath)) {
  $checks.Add((Add-Check "FAIL" ".env is missing"))
}

$adminPassword = $envValues["ADMIN_PASSWORD"]
$smsSecret = $envValues["SMS_WEBHOOK_SECRET"]
$sessionSecret = $envValues["ADMIN_SESSION_SECRET"]
$databaseUrl = $envValues["DATABASE_URL"]
$nodeEnv = $envValues["NODE_ENV"]
$codeWaitTimeoutMinutes = $envValues["CODE_WAIT_TIMEOUT_MINUTES"]
$getCodeRateLimitMax = $envValues["GET_CODE_RATE_LIMIT_MAX"]
$smsWebhookDebugLog = $envValues["SMS_WEBHOOK_DEBUG_LOG"]

if (!$adminPassword -or $adminPassword -eq "change-me" -or $adminPassword.Length -lt 12) {
  $checks.Add((Add-Check "FAIL" "ADMIN_PASSWORD is default or shorter than 12 characters"))
}

if (!$smsSecret -or $smsSecret -eq "replace-me" -or $smsSecret.Length -lt 24) {
  $checks.Add((Add-Check "FAIL" "SMS_WEBHOOK_SECRET is default or shorter than 24 characters"))
}

if (!$sessionSecret -or $sessionSecret -eq "replace-admin-session-secret" -or $sessionSecret.Length -lt 24) {
  $checks.Add((Add-Check "FAIL" "ADMIN_SESSION_SECRET is default or shorter than 24 characters"))
}

if ($smsSecret -and $sessionSecret -and $smsSecret -eq $sessionSecret) {
  $checks.Add((Add-Check "FAIL" "SMS_WEBHOOK_SECRET and ADMIN_SESSION_SECRET must be different"))
}

if ($nodeEnv -ne "production") {
  $checks.Add((Add-Check "WARN" "NODE_ENV is not production"))
}

if (!$databaseUrl) {
  $checks.Add((Add-Check "FAIL" "DATABASE_URL is missing"))
} elseif ($databaseUrl -like "*xianyu-dev.sqlite*") {
  $checks.Add((Add-Check "WARN" "DATABASE_URL still points to local dev SQLite"))
}

if ($smsWebhookDebugLog -eq "true") {
  $checks.Add((Add-Check "WARN" "SMS_WEBHOOK_DEBUG_LOG is enabled; disable it before production"))
}

if ($codeWaitTimeoutMinutes -and [int]$codeWaitTimeoutMinutes -gt 5) {
  $checks.Add((Add-Check "WARN" "CODE_WAIT_TIMEOUT_MINUTES is larger than the production recommendation of 5"))
}

if ($getCodeRateLimitMax -and [int]$getCodeRateLimitMax -gt 40) {
  $checks.Add((Add-Check "WARN" "GET_CODE_RATE_LIMIT_MAX is larger than the production recommendation of 40"))
}

if ($checks.Count -eq 0) {
  Write-Host "Production readiness check passed."
  exit 0
}

foreach ($check in $checks) {
  Write-Host ("[{0}] {1}" -f $check.Level, $check.Message)
}

if ($checks | Where-Object { $_.Level -eq "FAIL" }) {
  exit 1
}

exit 0
