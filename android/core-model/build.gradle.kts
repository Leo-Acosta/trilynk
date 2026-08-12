plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.trilynk.core.model"
    compileSdk = 36
    defaultConfig { minSdk = 29 }
}

dependencies {
    testImplementation(libs.junit)
}
