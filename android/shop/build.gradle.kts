plugins {
    id("com.android.application")
}

// The shop of docs/examples/shop for Android, which `appdyno demo` installs: the platform's own views and no library,
// so that it is a few dozen KB in the package and has no dependency to keep up. Its debug build is the one a person
// gets: an agent can read its data, its views and its requests, and stop it in the debugger.
android {
    namespace = "dev.appdyno.shop"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    buildToolsVersion = "37.0.0"
    defaultConfig {
        applicationId = "dev.appdyno.shop"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "1.0"
    }
    buildTypes {
        // what nothing reaches of Kotlin's library goes, which is nearly all of it; every name and line stays, as the
        // crash is there to be read
        debug {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles("keep.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    packaging {
        resources.excludes += listOf("kotlin/**", "META-INF/**", "DebugProbesKt.bin")
    }
    lint {
        warningsAsErrors = true
        abortOnError = true
    }
}
