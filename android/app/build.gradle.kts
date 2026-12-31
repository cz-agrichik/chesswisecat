plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

// android/editions.json: { "default": name, "editions": { name: { label, applicationId, audience, langs, defaultLang, genderNeutral, firebaseAppId } } }
@Suppress("UNCHECKED_CAST")
val editionsJson = groovy.json.JsonSlurper().parse(rootProject.file("editions.json")) as Map<String, Any?>
val defaultEdition = editionsJson["default"] as String
@Suppress("UNCHECKED_CAST")
val editions = editionsJson["editions"] as Map<String, Map<String, Any?>>

android {
    namespace = "com.wisecatchess.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "angr.wisecatchess.rustore"   // each build sets its own (editions.json)
        minSdk = 26          // Android 8.0
        targetSdk = 36
        versionCode = 3          // each upload to a store — one more (Google Play: 1 — 22.12.2026, 2 — 28.12.2026, 3 — 31.12.2026 adult)
        versionName = "0.3"
    }
    // The builds ("editions") come from android/editions.json — see the explanation there.
    flavorDimensions += "edition"
    productFlavors {
        for ((name, e) in editions) create(name) {
            dimension = "edition"
            if (name == defaultEdition) isDefault = true
            else versionNameSuffix = "-$name"
            // the app's id on the phone and in Google Play: each build its own (editions.json → applicationId)
            applicationId = e["applicationId"] as String? ?: "angr.wisecatchess.$name"
            buildConfigField("String", "LANGS", "\"${(e["langs"] as List<*>).joinToString(",")}\"")   // the languages to choose from
            buildConfigField("String", "AUDIENCE", "\"${e["audience"] ?: "kids"}\"")                 // kids | adult: the openings, the look, the lines
            buildConfigField("String", "DEFAULT_LANG", "\"${e["defaultLang"] ?: ""}\"")              // "" — the phone's language
            buildConfigField("boolean", "GENDER_NEUTRAL", "${e["genderNeutral"] == true}")          // false: boy / girl only, a boy by default
            buildConfigField("String", "FIREBASE_APP_ID", "\"${e["firebaseAppId"] ?: ""}\"")         // the account (read only for now)
            manifestPlaceholders["appLabel"] = e["label"] as String
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
}

// Stockfish — the site's own build (vendor/stockfish-19.0.2: stockfish-19-lite-single.js + .wasm, ≈ 2 MB, GPL-3.0 with its
// Copying.txt) goes into the APK's assets as it is, beside assets/sf.html (app/Stockfish.kt): no copy in android/
androidComponents {
    onVariants { variant -> variant.sources.assets?.addStaticSourceDirectory("../../vendor/stockfish-19.0.2") }
}

dependencies {
    implementation(project(":core"))
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    debugImplementation(libs.androidx.compose.ui.tooling)
    // the account: Google sign-in (Credential Manager) → Firebase Auth → Firestore (read only for now)
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.auth)
    implementation(libs.firebase.firestore)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services.auth)
    implementation(libs.googleid)
    implementation(libs.kotlinx.coroutines.play.services)
    // games with Maia: ONNX Runtime runs Maia-3 (the model — ≈ 22 MB — comes from the net the first time: MaiaEngine.kt)
    implementation(libs.onnxruntime.android)
}
