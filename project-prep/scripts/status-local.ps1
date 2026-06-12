$ErrorActionPreference = "Continue"

function Get-PortStatus {
  param(
    [string] $Name,
    [int] $Port,
    [string] $Url
  )

  $connection = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -First 1

  $listening = [bool]$connection
  $httpOk = $false

  if ($Url) {
    try {
      $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
      $httpOk = $response.StatusCode -ge 200 -and $response.StatusCode -lt 400
    } catch {
      $httpOk = $false
    }
  }

  [PSCustomObject]@{
    Name = $Name
    Port = $Port
    Listening = $listening
    HttpOk = $httpOk
    PID = if ($connection) { $connection.OwningProcess } else { $null }
  }
}

$statuses = @(
  Get-PortStatus -Name "API" -Port 3001 -Url "http://127.0.0.1:3001/health"
  Get-PortStatus -Name "Web" -Port 5173 -Url "http://127.0.0.1:5173/admin/login"
)

$statuses | Format-Table -AutoSize

if ($statuses | Where-Object { !$_.Listening -or !$_.HttpOk }) {
  exit 1
}

exit 0
