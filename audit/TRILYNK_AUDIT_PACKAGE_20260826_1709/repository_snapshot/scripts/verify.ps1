Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

Write-Host "TRILYNK verification"
Write-Host "Checking Java..."
java -version

Push-Location "$PSScriptRoot\..\android"
try {
    .\gradlew.bat test
    .\gradlew.bat lint
    .\gradlew.bat :app:assembleDebug
}
finally {
    Pop-Location
}
