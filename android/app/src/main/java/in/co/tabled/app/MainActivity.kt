package `in`.co.tabled.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.print.PrintAttributes
import android.print.PrintManager
import android.view.KeyEvent
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.ProgressBar
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature
import com.google.firebase.messaging.FirebaseMessaging

/**
 * Tabled Android app.
 *
 * A thin native shell around the existing Tabled web dashboards. It loads the
 * live site (same backend, same session cookies, same business logic), adds a
 * native splash/icon, file-upload support, Android printing and push
 * notifications. The public customer ordering site is untouched and still runs
 * in the browser without the app.
 */
class MainActivity : Activity() {

    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    private val appBaseUrl: String get() = BuildConfig.APP_URL
    private val allowedHost: String get() = Uri.parse(appBaseUrl).host ?: "tabled.co.in"

    private val fileChooserRequest = 1001
    private val notificationPermissionRequest = 1002

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Android 12+ swaps the splash theme itself via postSplashScreenTheme;
        // older versions need it switched once the activity is starting.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            setTheme(R.style.Theme_Tabled)
        }

        val root = android.widget.FrameLayout(this)
        webView = WebView(this)
        progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            visibility = View.GONE
            setProgressTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#E4572E")))
        }
        root.addView(webView, android.widget.FrameLayout.LayoutParams(-1, -1))
        root.addView(progressBar, android.widget.FrameLayout.LayoutParams(-1, 6))
        setContentView(root)

        configureWebView()
        requestNotificationPermission()

        val target = resolveStartUrl(intent)
        webView.loadUrl(target)

        registerForPushToken()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val target = resolveStartUrl(intent)
        webView.loadUrl(target)
    }

    private fun resolveStartUrl(intent: Intent?): String {
        val path = intent?.getStringExtra("path")
        if (!path.isNullOrBlank()) return appBaseUrl + path
        val data: Uri? = intent?.data
        if (data != null && data.host == allowedHost) return data.toString()
        return "$appBaseUrl/dashboard"
    }

    private fun configureWebView() {
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.loadsImagesAutomatically = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.javaScriptCanOpenWindowsAutomatically = true
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.userAgentString = settings.userAgentString + " TabledApp/${BuildConfig.VERSION_NAME}"

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(webView.settings, false)
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest,
            ): Boolean {
                val url = request.url
                if (url.host == allowedHost) return false
                // Open anything outside Tabled in the system browser.
                startActivity(Intent(Intent.ACTION_VIEW, url))
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                super.onPageFinished(view, url)
                progressBar.visibility = View.GONE
                attachBridgeIfNeeded(url)
                registerTokenInPage(url)
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, newProgress: Int) {
                progressBar.progress = newProgress
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }

            override fun onShowFileChooser(
                webView: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams,
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }
                return try {
                    startActivityForResult(
                        Intent.createChooser(intent, "Choose image"),
                        fileChooserRequest,
                    )
                    true
                } catch (e: Exception) {
                    filePathCallback = null
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                request.grant(request.resources)
            }
        }
    }

    /** Exposes a tiny native bridge to the trusted Tabled origin only. */
    private fun attachBridgeIfNeeded(url: String) {
        if (Uri.parse(url).host != allowedHost) return
        webView.removeJavascriptInterface("TabledNative")
        webView.addJavascriptInterface(WebAppInterface(), "TabledNative")
    }

    private inner class WebAppInterface {
        @JavascriptInterface
        fun printPage() {
            runOnUiThread { printCurrentPage() }
        }

        @JavascriptInterface
        fun notifyOrder(title: String, body: String) {
            runOnUiThread { TabledNotifications.show(this@MainActivity, title, body, "/dashboard/orders") }
        }

        @JavascriptInterface
        fun platform(): String = "android"

        // Bluetooth Classic (ESC/POS) printing, used by the printer page.
        @JavascriptInterface
        fun bluetoothSupported(): Boolean = BluetoothPrinter.isSupported(this@MainActivity)

        @JavascriptInterface
        fun bluetoothScan(): String = BluetoothPrinter.listPaired(this@MainActivity)

        @JavascriptInterface
        fun bluetoothConnect(address: String): String =
            BluetoothPrinter.connect(this@MainActivity, address)

        @JavascriptInterface
        fun bluetoothDisconnect(): String = BluetoothPrinter.disconnect()

        @JavascriptInterface
        fun bluetoothPrint(base64: String): String = BluetoothPrinter.print(base64)

        @JavascriptInterface
        fun bluetoothStatus(): String = BluetoothPrinter.status()
    }

    private fun printCurrentPage() {
        val printManager = getSystemService(PrintManager::class.java) ?: return
        val adapter = webView.createPrintDocumentAdapter("Tabled KOT")
        printManager.print("Tabled KOT", adapter, PrintAttributes.Builder().build())
    }

    private fun registerForPushToken() {
        try {
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                if (!task.isSuccessful) return@addOnCompleteListener
                pushToken = task.result
                registerTokenInPage(webView.url ?: return@addOnCompleteListener)
            }
        } catch (e: Exception) {
            // Firebase is not configured (e.g. placeholder google-services.json);
            // the app still works, it just will not receive push notifications.
        }
    }

    private fun registerTokenInPage(url: String) {
        val token = pushToken ?: return
        val uri = Uri.parse(url)
        if (uri.host != allowedHost) return
        if (!uri.path.orEmpty().startsWith("/dashboard") && !uri.path.orEmpty().startsWith("/admin")) return
        val script = """
            (function(){
              try {
                fetch('/api/push/register', {
                  method:'POST',
                  headers:{'Content-Type':'application/json'},
                  body: JSON.stringify({ token:'$token', platform:'android' })
                }).catch(function(){});
              } catch (e) {}
            })();
        """.trimIndent()
        webView.evaluateJavascript(script, null)
    }

    private fun requestNotificationPermission() {
        val missing = mutableListOf<String>()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) !=
                android.content.pm.PackageManager.PERMISSION_GRANTED
            ) {
                missing.add(android.Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        // Bluetooth printing needs these at runtime on Android 12 and above.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (checkSelfPermission(android.Manifest.permission.BLUETOOTH_CONNECT) !=
                android.content.pm.PackageManager.PERMISSION_GRANTED
            ) {
                missing.add(android.Manifest.permission.BLUETOOTH_CONNECT)
            }
            if (checkSelfPermission(android.Manifest.permission.BLUETOOTH_SCAN) !=
                android.content.pm.PackageManager.PERMISSION_GRANTED
            ) {
                missing.add(android.Manifest.permission.BLUETOOTH_SCAN)
            }
        }

        if (missing.isNotEmpty()) {
            requestPermissions(missing.toTypedArray(), notificationPermissionRequest)
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == fileChooserRequest) {
            val callback = filePathCallback ?: return
            filePathCallback = null
            val results: Array<Uri>? = when {
                data == null -> null
                data.clipData != null -> {
                    val clip = data.clipData!!
                    Array(clip.itemCount) { index -> clip.getItemAt(index).uri }
                }
                data.data != null -> arrayOf(data.data!!)
                else -> null
            }
            callback.onReceiveValue(results)
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK && webView.canGoBack()) {
            webView.goBack()
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onDestroy() {
        BluetoothPrinter.disconnect()
        webView.destroy()
        super.onDestroy()
    }

    companion object {
        @Volatile
        private var pushToken: String? = null
    }
}
