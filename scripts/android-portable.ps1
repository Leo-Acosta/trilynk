param(
    [string]$ProjectRoot = (Resolve-Path "$PSScriptRoot\..").Path
)

$toolchain = Join-Path $ProjectRoot ".toolchain"
$jdk = Join-Path $toolchain "jdk17\jdk-17.0.20+8"
$sdk = Join-Path $toolchain "android-sdk"
$gradle = Join-Path $toolchain "gradle-8.13"
$gradleUserHome = Join-Path $toolchain "gradle-user-home"

if (-not (Test-Path (Join-Path $jdk "bin\java.exe"))) {
    throw "Portable JDK not found at $jdk"
}
if (-not (Test-Path (Join-Path $sdk "cmdline-tools\latest\bin\sdkmanager.bat"))) {
    throw "Portable Android sdkmanager not found at $sdk"
}
if (-not (Test-Path (Join-Path $gradle "bin\gradle.bat"))) {
    throw "Portable Gradle not found at $gradle"
}

$env:JAVA_HOME = $jdk
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:GRADLE_USER_HOME = $gradleUserHome
$env:Path = "$jdk\bin;$sdk\cmdline-tools\latest\bin;$sdk\platform-tools;$gradle\bin;$env:Path"

[pscustomobject]@{
    ProjectRoot = $ProjectRoot
    JAVA_HOME = $env:JAVA_HOME
    ANDROID_SDK_ROOT = $env:ANDROID_SDK_ROOT
    GRADLE_USER_HOME = $env:GRADLE_USER_HOME
    Gradle = (Join-Path $gradle "bin\gradle.bat")
}
