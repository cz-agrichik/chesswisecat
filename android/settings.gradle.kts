// The Android app of «The Wise Chess Cat» (docs/ANDROID.md). Open THIS folder (android/) in Android Studio.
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
rootProject.name = "WiseChessCat"
include(":app")   // the screens (Android, Jetpack Compose)
include(":core")  // the logic without Android: chess rules, puzzles, openings, progress (later — iPhone too)
