pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "TRILYNK"

include(":app")
include(":core-model")
include(":core-cot")
include(":core-network")
include(":core-database")
include(":core-ui")
include(":core-security")
include(":core-maps")
include(":module-location")
include(":module-markers")
include(":module-messaging")
include(":module-connectivity")
include(":module-settings")
include(":module-audio")
include(":module-drone")
include(":feature-compass")
