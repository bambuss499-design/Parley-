-keep class com.luai.localai.engine.LlamaNative { *; }
-keep class com.luai.localai.engine.TokenCallback { *; }
-keepclasseswithmembernames class * {
    native <methods>;
}
