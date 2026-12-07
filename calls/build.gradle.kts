plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "app.parley.calls"
    compileSdk = 36
    defaultConfig {
        applicationId = "app.parley.calls"
        minSdk = 31
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    // CI can inject a persistent release key. Never silently accept a partial configuration.
    val signingFile = System.getenv("PARLEY_CALLS_KEYSTORE_FILE")
    val signingPassword = System.getenv("PARLEY_CALLS_KEYSTORE_PASSWORD")
    val signingAlias = System.getenv("PARLEY_CALLS_KEY_ALIAS")
    val signingKeyPassword = System.getenv("PARLEY_CALLS_KEY_PASSWORD")
    val signingValues = listOf(signingFile, signingPassword, signingAlias, signingKeyPassword)
    require(signingValues.all { it.isNullOrBlank() } || signingValues.all { !it.isNullOrBlank() }) { "Incomplete PARLEY_CALLS release signing configuration" }
    if (signingValues.all { !it.isNullOrBlank() }) {
        signingConfigs.create("stableRelease") {
            storeFile = file(signingFile!!)
            storePassword = signingPassword
            keyAlias = signingAlias
            keyPassword = signingKeyPassword
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("stableRelease") ?: signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlin { jvmToolchain(17) }
    buildFeatures { compose = true }
}

dependencies {
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.foundation)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)
    testImplementation(libs.junit)
    androidTestImplementation("androidx.test:core:1.6.1")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
