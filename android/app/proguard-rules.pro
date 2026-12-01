# Keep Firebase Messaging classes.
-keep class com.google.firebase.** { *; }
-dontwarn com.google.firebase.**

# Keep the JavaScript bridge methods reachable from WebView.
-keepclassmembers class in.co.tabled.app.MainActivity$WebAppInterface {
    public *;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
