param(
  [Parameter(Mandatory = $true)][string]$AllowedIps,
  [Parameter(Mandatory = $true)][string]$PfxPath,
  [string]$BindAddress = "<REDACTED_PRIVATE_IP>",
  [int]$Port = 9443,
  [string]$ClientCaPath = ""
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$edgeRoot = Join-Path $projectRoot "edge"

if (-not (Test-Path -LiteralPath $PfxPath -PathType Leaf)) {
  throw "No existe el certificado PFX: $PfxPath"
}

$securePassphrase = Read-Host "Clave del certificado PFX" -AsSecureString
$plainPassphrase = [System.Net.NetworkCredential]::new("", $securePassphrase).Password

try {
  $env:TRILYNK_FIELD_HOST = $BindAddress
  $env:TRILYNK_FIELD_PORT = [string]$Port
  $env:TRILYNK_FIELD_ALLOWED_IPS = $AllowedIps
  $env:TRILYNK_FIELD_TLS_PFX = (Resolve-Path -LiteralPath $PfxPath).Path
  $env:TRILYNK_FIELD_TLS_PASSPHRASE = $plainPassphrase
  if ($ClientCaPath) {
    $env:TRILYNK_FIELD_CLIENT_CA = (Resolve-Path -LiteralPath $ClientCaPath).Path
  }
  Push-Location $edgeRoot
  try { node src/field-access-gateway.js }
  finally { Pop-Location }
}
finally {
  $plainPassphrase = $null
  Remove-Item Env:TRILYNK_FIELD_TLS_PASSPHRASE -ErrorAction SilentlyContinue
}
