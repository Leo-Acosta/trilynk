param(
  [Parameter(Mandatory = $true)][string]$Endpoint,
  [Parameter(Mandatory = $true)][string]$ClientCert,
  [Parameter(Mandatory = $true)][string]$ClientKey,
  [Parameter(Mandatory = $true)][string]$CaCert,
  [string]$ServerPinSha256 = "",
  [int]$TimeoutMs = 10000
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$edge = Join-Path $root "edge"

if (-not $Endpoint.StartsWith("https://", [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "Endpoint must use https://"
}

foreach ($file in @($ClientCert, $ClientKey, $CaCert)) {
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
    throw "Required TLS file not found: $file"
  }
}

$env:TRILYNK_TAK_GATEWAY_URL = $Endpoint
$env:TRILYNK_TAK_CLIENT_CERT = (Resolve-Path -LiteralPath $ClientCert).Path
$env:TRILYNK_TAK_CLIENT_KEY = (Resolve-Path -LiteralPath $ClientKey).Path
$env:TRILYNK_TAK_CA_CERT = (Resolve-Path -LiteralPath $CaCert).Path
$env:TRILYNK_TAK_TIMEOUT_MS = [string]$TimeoutMs
if ($ServerPinSha256) {
  $env:TRILYNK_TAK_SERVER_PIN_SHA256 = $ServerPinSha256
} else {
  Remove-Item Env:TRILYNK_TAK_SERVER_PIN_SHA256 -ErrorAction SilentlyContinue
}

Push-Location $edge
try {
  & node "src/server.js"
} finally {
  Pop-Location
}
