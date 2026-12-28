// The logic without Android (plain Kotlin): what the site has in src/core and src/game. Tested with JUnit.
plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
}
java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}
kotlin {
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }
}
dependencies {
    api(libs.kotlinx.serialization.json)
    api(libs.kotlinx.coroutines.core)     // the analysis of a game (MistakeFinder): many judgements at once
    testImplementation(libs.junit)
}
