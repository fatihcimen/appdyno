plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

// A deterministic app with the screen kinds the agent must handle (lists, dialogs, Compose, text fields,
// moving content, slow focus, a web view, a crash and a hang). Debug, but for what only a store's build shows.
android {
    namespace = "dev.appdyno.fixture"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    buildToolsVersion = "37.0.0"
    ndkVersion = "30.0.16248370"
    defaultConfig {
        // -PoldTarget: built for an old Android, a harmless app that Play Protect warns about on a real phone
        val oldTarget = project.hasProperty("oldTarget")
        applicationId = if (oldTarget) "dev.appdyno.fixture.oldtarget" else "dev.appdyno.fixture"
        minSdk = if (oldTarget) 24 else 26
        targetSdk = if (oldTarget) 24 else 37
        versionCode = 1
        versionName = "0.1.0"
        ndk { abiFilters += listOf("arm64-v8a", "x86_64") }
        // the platform's own runner, which `am instrument -r` reports case by case: a runner that is not appdyno's
        testInstrumentationRunner = "android.test.InstrumentationTestRunner"
    }
    useLibrary("android.test.runner")
    useLibrary("android.test.base")
    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "4.1.2"
        }
    }
    buildTypes {
        // the pseudo-languages en-XA and ar-XB of the app's own words, which launch_app language takes
        debug {
            isPseudoLocalesEnabled = true
        }
        // not debuggable, as a Baseline Profile needs, and it holds the profile Compose's libraries ship
        release {
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    buildFeatures {
        compose = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    lint {
        warningsAsErrors = true
        abortOnError = true
    }
}

dependencies {
    val bom = platform("androidx.compose:compose-bom:2026.09.00")
    implementation(bom)
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.foundation:foundation")
    // the client most apps make requests with, WebSockets and streams included: in this test app alone
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    // a bottom sheet as Material's views build it: the window and the ids an app's sheet has
    implementation("com.google.android.material:material:1.14.0")
    // a screen laid out as most apps' are, in a ConstraintLayout; the version Material brings already
    implementation("androidx.constraintlayout:constraintlayout:2.2.1")
}
