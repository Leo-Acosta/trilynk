param(
    [switch]$InstallDebugApk,
    [string]$PackageName = "com.trilynk.mobile.dev"
)

$ErrorActionPreference = "Stop"
$projectRoot = (Resolve-Path "$PSScriptRoot\..").Path
$toolchain = & "$PSScriptRoot\android-portable.ps1" -ProjectRoot $projectRoot
$adb = Join-Path $toolchain.ANDROID_SDK_ROOT "platform-tools\adb.exe"
$apk = Join-Path $projectRoot "android\app\build\outputs\apk\debug\app-debug.apk"

if (-not (Test-Path -LiteralPath $adb)) {
    throw "ADB portable no encontrado: $adb"
}

$deviceLines = & $adb devices -l | Select-Object -Skip 1 | Where-Object { $_ -match "\sdevice\s" }
if (-not $deviceLines) {
    Write-Host "BLOQUEADO: no hay celular o tablet Android autorizado por ADB." -ForegroundColor Yellow
    Write-Host "Conecte el dispositivo, habilite depuracion USB y acepte la huella RSA."
    exit 2
}

Write-Host "DISPOSITIVOS AUTORIZADOS:" -ForegroundColor Cyan
$deviceLines | ForEach-Object { Write-Host "  $_" }

if ($InstallDebugApk) {
    if (-not (Test-Path -LiteralPath $apk)) {
        throw "APK debug no encontrado. Ejecute :app:assembleDebug antes de instalar."
    }
    & $adb install -r $apk
    if ($LASTEXITCODE -ne 0) { throw "ADB no pudo instalar el APK" }
}

Write-Host "\nCAPACIDADES DEL DISPOSITIVO:" -ForegroundColor Cyan
& $adb shell pm list features | Select-String "camera|microphone|location|sensor.compass|sensor.accelerometer"
Write-Host "\nPERMISOS TRILYNK:" -ForegroundColor Cyan
& $adb shell dumpsys package $PackageName | Select-String "CAMERA|RECORD_AUDIO|ACCESS_FINE_LOCATION|granted="
Write-Host "\nVALIDACION MANUAL PENDIENTE:" -ForegroundColor Yellow
Write-Host "  1. Abrir mapa y confirmar PMTiles sin red."
Write-Host "  2. Activar GPS y verificar marcador/precision."
Write-Host "  3. Rotar vertical/horizontal y suspender/reanudar."
Write-Host "  4. Capturar foto, video y nota de voz; revisar SHA-256 y almacenamiento privado."
