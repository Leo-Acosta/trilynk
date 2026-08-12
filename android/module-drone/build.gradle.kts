plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.trilynk.module.drone"
    compileSdk = 36
    defaultConfig { minSdk = 29 }
}

dependencies {
    implementation(project(":core-model"))
    testImplementation(libs.junit)
}
