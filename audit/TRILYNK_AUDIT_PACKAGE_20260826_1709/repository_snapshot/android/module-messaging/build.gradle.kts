plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.trilynk.module.messaging"
    compileSdk = 36
    defaultConfig { minSdk = 29 }
}

dependencies {
    implementation(project(":core-model"))
    implementation(project(":core-network"))
}
