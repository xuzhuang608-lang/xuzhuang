$ErrorActionPreference = "Continue"

function Stop-PortProcess {
  param(
    [string] $Name,
    [int] $Port
  )

  $connections = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
  $processIds = $connections | Select-Object -ExpandProperty OwningProcess -Unique

  if (!$processIds) {
    Write-Host "$Name is not listening on port $Port"
    return
  }

  foreach ($processId in $processIds) {
    if ($processId -and $processId -ne 0) {
      Stop-Process -Id $processId -Force
      Write-Host "$Name stopped on port $Port (PID $processId)"
    }
  }
}

Stop-PortProcess -Name "API" -Port 3001
Stop-PortProcess -Name "Web" -Port 5173
