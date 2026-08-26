plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "com.trilynk.core.maps"
    compileSdk = 36
    defaultConfig { minSdk = 29 }
    buildFeatures { compose = true }
}

dependencies {
    implementation(project(":core-model"))
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.ui)
    implementation(libs.maplibre.android)
    testImplementation(libs.junit)
}
