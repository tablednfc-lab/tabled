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

    private lateinit var rootView: android.widget.FrameLayout
    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var updateOverlay: View? = null
    private var updateCritical = false
    private var updateDownloading = false
    private var lastUpdateCode = 0
    private var bridgeAttached = false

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

        rootView = android.widget.FrameLayout(this)
        webView = WebView(this)
        progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            visibility = View.GONE
            setProgressTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#E4572E")))
        }
        rootView.addView(webView, android.widget.FrameLayout.LayoutParams(-1, -1))
        rootView.addView(progressBar, android.widget.FrameLayout.LayoutParams(-1, 6))
        setContentView(rootView)

        configureWebView()
        requestNotificationPermission()

        val target = resolveStartUrl(intent)
        webView.loadUrl(target)

        registerForPushToken()
        checkForUpdate()
        startKotServiceIfConfigured()
    }

    override fun onResume() {
        super.onResume()
        if (updateOverlay == null) checkForUpdate()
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
        settings.userAgentString =
            settings.userAgentString + " TabledApp/${BuildConfig.VERSION_NAME};code=${BuildConfig.VERSION_CODE}"

        // Attach the bridge before the first page loads so the dashboard never
        // races the injection. It stays available across all navigations.
        if (!bridgeAttached) {
            webView.addJavascriptInterface(WebAppInterface(), "TabledNative")
            bridgeAttached = true
        }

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
                syncPrinterConfigFromServer(url)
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
        // Add the interface once. addJavascriptInterface is scoped to the
        // WebView (not the page), so it survives every navigation. Re-adding on
        // each page load is what used to make the bridge flicker away mid-call.
        if (!bridgeAttached) {
            webView.addJavascriptInterface(WebAppInterface(), "TabledNative")
            bridgeAttached = true
        }
    }

    private inner class WebAppInterface {
        @JavascriptInterface
        fun printPage(): String {
            // WebView does not implement window.print(), so route the bill
            // through Android's PrintManager. Report failure to the page so the
            // button can show an error instead of doing nothing.
            val manager = getSystemService(PrintManager::class.java)
                ?: return "{\"ok\":false,\"error\":\"Printing is not available on this device.\"}"
            return try {
                runOnUiThread {
                    val adapter = webView.createPrintDocumentAdapter("Tabled Bill")
                    manager.print("Tabled Bill", adapter, PrintAttributes.Builder().build())
                }
                "{\"ok\":true}"
            } catch (e: Exception) {
                "{\"ok\":false,\"error\":\"Could not open the print dialog.\"}"
            }
        }

        @JavascriptInterface
        fun notifyOrder(title: String, body: String) {
            runOnUiThread { TabledNotifications.show(this@MainActivity, title, body, "/dashboard/orders") }
        }

        @JavascriptInterface
        fun platform(): String = "android"

        // Bluetooth Classic (ESC/POS) printing, used by the printer page.
        // All calls go through the single application-level BluetoothManager so
        // KOT and Final Bill share one socket.
        @JavascriptInterface
        fun bridgeVersion(): Int = BRIDGE_VERSION

        @JavascriptInterface
        fun bluetoothSupported(): Boolean = BluetoothManager.isSupported()

        @JavascriptInterface
        fun bluetoothPermission(): String = BluetoothManager.permissionState(this@MainActivity)

        @JavascriptInterface
        fun bluetoothState(): String = BluetoothManager.snapshot().state.wire

        @JavascriptInterface
        fun bluetoothScan(): String = BluetoothManager.listPaired(this@MainActivity)

        @JavascriptInterface
        fun bluetoothConnect(address: String): String =
            BluetoothManager.connect(this@MainActivity, address)

        @JavascriptInterface
        fun bluetoothDisconnect(): String = BluetoothManager.disconnect()

        @JavascriptInterface
        fun bluetoothPrint(base64: String): String =
            BluetoothManager.print(this@MainActivity, base64)

        @JavascriptInterface
        fun bluetoothStatus(): String = BluetoothManager.statusJson()

        // Persistent KOT printing runs in a foreground service so it keeps
        // going when the user leaves the Printer & KOT page.
        @JavascriptInterface
        fun kotServiceSupported(): Boolean = true

        @JavascriptInterface
        fun kotServiceStart(address: String?, name: String?): String {
            PrinterStore.savePrinter(this@MainActivity, address, name)
            PrinterStore.setAutoEnabled(this@MainActivity, true)
            runOnUiThread {
                maybeRequestBatteryExemption()
                KotPrinterService.start(this@MainActivity, address, name)
            }
            return JSON_OK
        }

        @JavascriptInterface
        fun kotServiceStop(): String {
            PrinterStore.setAutoEnabled(this@MainActivity, false)
            KotPrinterService.stop(this@MainActivity)
            return JSON_OK
        }

        @JavascriptInterface
        fun kotServiceSavePrinter(address: String?, name: String?): String {
            PrinterStore.savePrinter(this@MainActivity, address, name)
            if (PrinterStore.autoEnabled(this@MainActivity)) {
                KotPrinterService.stop(this@MainActivity)
                KotPrinterService.start(this@MainActivity, address, name)
            }
            return JSON_OK
        }

        @JavascriptInterface
        fun kotServiceStatus(): String = KotPrinterService.status(this@MainActivity)
    }

    private fun startKotServiceIfConfigured() {
        val address = PrinterStore.address(this) ?: return
        if (!PrinterStore.autoEnabled(this)) return
        KotPrinterService.start(this, address, PrinterStore.name(this))
    }

    /**
     * When the app opens straight to the dashboard, pull the saved printer from
     * the server so background printing starts without visiting the settings
     * page first. Best effort: failures are ignored.
     */
    private fun syncPrinterConfigFromServer(url: String) {
        val uri = Uri.parse(url)
        if (uri.host != allowedHost) return
        val path = uri.path.orEmpty()
        if (!path.startsWith("/dashboard") && !path.startsWith("/admin")) return
        val cookie = CookieManager.getInstance().getCookie(appBaseUrl) ?: return

        Thread {
            try {
                val connection =
                    java.net.URL("$appBaseUrl/api/printer").openConnection() as java.net.HttpURLConnection
                try {
                    connection.requestMethod = "GET"
                    connection.connectTimeout = 12_000
                    connection.readTimeout = 15_000
                    connection.setRequestProperty("Cookie", cookie)
                    connection.setRequestProperty("Accept", "application/json")
                    if (connection.responseCode !in 200..299) return@Thread
                    val body = connection.inputStream.bufferedReader().use { it.readText() }
                    val printer = org.json.JSONObject(body).optJSONObject("printer") ?: return@Thread
                    if (printer.optString("connectionType") != "bluetooth") return@Thread
                    val enabled = printer.optBoolean("enabled", false)
                    val address = printer.optString("bluetoothAddress", "")
                    val name = printer.optString("bluetoothName", "")
                    if (address.isBlank()) return@Thread
                    PrinterStore.savePrinter(this, address, name)
                    PrinterStore.setAutoEnabled(this, enabled)
                    if (enabled) {
                        KotPrinterService.start(this, address, name)
                    }
                } finally {
                    connection.disconnect()
                }
            } catch (ignored: Exception) {
                // Offline or signed out; the dashboard flow still works.
            }
        }.start()
    }

    private fun maybeRequestBatteryExemption() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return
        val power = getSystemService(android.os.PowerManager::class.java) ?: return
        if (power.isIgnoringBatteryOptimizations(packageName)) return
        try {
            val intent = Intent(
                android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:$packageName"),
            )
            startActivity(intent)
        } catch (ignored: Exception) {
            // Some devices do not expose the dialog; the foreground service
            // still works without the exemption.
        }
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

    private fun checkForUpdate() {
        UpdateGate.check(this) { info -> handleUpdate(info) }
    }

    private fun handleUpdate(info: UpdateGate.UpdateInfo?) {
        if (info == null) {
            // Already up to date; clear any blocking prompt (e.g. after install).
            if (updateOverlay != null) hideUpdateScreen()
            return
        }
        // Respect "Remind Me Later" for optional updates; critical ones always show.
        if (!info.critical && info.latestVersionCode > 0) {
            if (info.latestVersionCode <= UpdateStore.dismissedCode(this)) return
        }
        showUpdateScreen(info)
    }

    /** Popup for both optional and critical updates. */
    private fun showUpdateScreen(info: UpdateGate.UpdateInfo) {
        if (updateOverlay != null) return
        val critical = info.critical
        updateCritical = critical
        lastUpdateCode = info.latestVersionCode
        val density = resources.displayMetrics.density
        fun dp(value: Int) = (value * density).toInt()

        val container = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.VERTICAL
            gravity = android.view.Gravity.CENTER
            setBackgroundColor(Color.WHITE)
            setPadding(dp(28), dp(28), dp(28), dp(28))
            isClickable = true
            isFocusable = true
        }

        fun label(value: String, size: Float, color: Int, bold: Boolean, top: Int): android.widget.TextView =
            android.widget.TextView(this).apply {
                text = value
                textSize = size
                setTextColor(color)
                gravity = android.view.Gravity.CENTER
                if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
                setPadding(0, dp(top), 0, 0)
            }

        val icon = android.widget.ImageView(this).apply {
            setImageResource(R.mipmap.ic_launcher)
        }
        container.addView(icon, android.widget.LinearLayout.LayoutParams(dp(64), dp(64)))

        container.addView(
            label(
                if (critical) "Update required" else "New Tabled Update Available",
                23f,
                Color.parseColor("#18181B"),
                true,
                24,
            ),
        )
        container.addView(
            label(
                if (critical) {
                    "This version of the Tabled app is no longer supported. Install the latest version to keep taking orders."
                } else {
                    "A newer version of Tabled is available. Update now for the latest fixes and improvements."
                },
                14f,
                Color.parseColor("#52525B"),
                false,
                10,
            ),
        )

        val notes = info.releaseNotes.trim()
        if (notes.isNotEmpty()) {
            val notesView = label("What's new\n$notes", 13f, Color.parseColor("#3F3F46"), false, 16)
            notesView.gravity = android.view.Gravity.START
            container.addView(notesView, android.widget.LinearLayout.LayoutParams(-1, -2))
        }

        container.addView(
            label(
                "Installed ${BuildConfig.VERSION_NAME}  ·  Latest ${info.latestVersion}",
                12f,
                Color.parseColor("#71717A"),
                false,
                16,
            ),
        )

        val errorView = label("", 12f, Color.parseColor("#B91C1C"), false, 12)
        errorView.visibility = View.GONE
        container.addView(errorView, android.widget.LinearLayout.LayoutParams(-1, -2))
        fun showError(message: String) {
            errorView.text = message
            errorView.visibility = View.VISIBLE
        }

        val updateButton = android.widget.Button(this).apply {
            text = "Update Now"
            textSize = 15f
            isAllCaps = false
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("#C15627"))
            setOnClickListener {
                if (updateDownloading) return@setOnClickListener
                if (info.apkUrl == null) {
                    showError("No download link is available. Ask your manager for the update.")
                    return@setOnClickListener
                }
                if (!UpdateManager.canInstall(this@MainActivity)) {
                    showError("Allow \"Install unknown apps\" for Tabled, then tap Update Now again.")
                    UpdateManager.openInstallPermissionSettings(this@MainActivity)
                    return@setOnClickListener
                }
                updateDownloading = true
                isEnabled = false
                text = "Starting download…"
                UpdateManager.downloadAndInstall(
                    this@MainActivity,
                    info,
                    onProgress = { percent -> text = "Downloading… $percent%" },
                    onError = { message ->
                        updateDownloading = false
                        isEnabled = true
                        text = "Update Now"
                        showError(message)
                    },
                )
            }
        }
        container.addView(
            updateButton,
            android.widget.LinearLayout.LayoutParams(-1, dp(48)).apply { topMargin = dp(20) },
        )

        val secondary = android.widget.Button(this).apply {
            text = if (critical) "Check again" else "Remind Me Later"
            textSize = 15f
            isAllCaps = false
            setTextColor(Color.parseColor("#18181B"))
            setOnClickListener {
                if (critical) {
                    hideUpdateScreen()
                    checkForUpdate()
                } else {
                    if (info.latestVersionCode > 0) {
                        UpdateStore.remindLater(this@MainActivity, info.latestVersionCode)
                    }
                    hideUpdateScreen()
                }
            }
        }
        container.addView(
            secondary,
            android.widget.LinearLayout.LayoutParams(-1, dp(48)).apply { topMargin = dp(10) },
        )

        webView.visibility = View.INVISIBLE
        rootView.addView(container, android.widget.FrameLayout.LayoutParams(-1, -1))
        updateOverlay = container
    }

    private fun hideUpdateScreen() {
        updateOverlay?.let { rootView.removeView(it) }
        updateOverlay = null
        updateDownloading = false
        webView.visibility = View.VISIBLE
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
        // Critical updates block back. Optional updates can be dismissed, which
        // behaves like "Remind Me Later" so the prompt does not nag.
        if (updateOverlay != null) {
            if (!updateCritical && keyCode == KeyEvent.KEYCODE_BACK) {
                if (lastUpdateCode > 0) UpdateStore.remindLater(this, lastUpdateCode)
                hideUpdateScreen()
                return true
            }
            return true
        }
        if (keyCode == KeyEvent.KEYCODE_BACK && webView.canGoBack()) {
            webView.goBack()
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onDestroy() {
        // Printing is owned by KotPrinterService; do not tear down the socket
        // when the activity goes away. The service keeps running in the
        // background until automatic printing is switched off.
        webView.destroy()
        super.onDestroy()
    }

    companion object {
        @Volatile
        private var pushToken: String? = null
        private const val JSON_OK = "{\"ok\":true}"

        /** Bumped whenever the native bridge contract changes. */
        private const val BRIDGE_VERSION = 2
    }
}
