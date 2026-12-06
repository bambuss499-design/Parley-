-keep class app.parley.mobile.engine.LlamaNative { *; }
-keep class app.parley.mobile.engine.TokenCallback { *; }
-keepclasseswithmembernames class * {
    native <methods>;
}
