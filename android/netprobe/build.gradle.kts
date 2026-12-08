plugins {
    id("com.android.application")
}

// Never installed: the classes.dex of its APK is loaded into a debuggable app as it starts, by appdyno's network
// probe on Android. Java alone, with no library: the class loader it is loaded by sees the platform's classes only.
android {
    namespace = "dev.appdyno.netprobe"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    buildToolsVersion = "37.0.0"
    defaultConfig {
        applicationId = "dev.appdyno.netprobe"
        // the probe goes in by `am start --suspend`, which Android 14 brought
        minSdk = 34
        targetSdk = 37
        versionCode = 1
        versionName = "1.5.3"
    }
    buildTypes {
        // one classes.dex of its own classes, by their names: the Kotlin the plugin adds is not reached, and goes
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles("keep.pro")
        }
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
