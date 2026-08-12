plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.trilynk.module.settings"
    compileSdk = 36
    defaultConfig { minSdk = 29 }
}
