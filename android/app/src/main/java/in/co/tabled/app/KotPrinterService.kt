package `in`.co.tabled.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.webkit.CookieManager
import androidx.core.app.NotificationCompat
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.min

/**
 * Owns the Bluetooth KOT printer and the order-print listener for as long as
 * automatic printing is enabled. Running this in a foreground service means
 * leaving the Printer & KOT settings page (or the app) no longer disconnects
 * the printer or stops printing.
 *
 * It polls the existing print queue over the signed-in WebView session, so all
 * the claim / retry / dedupe guarantees stay on the server. The server now
 * renders each job to ESC/POS base64, so this class only moves bytes.
 */
class KotPrinterService : Service() {

    private val workerLock = Object()
    @Volatile private var active = false
    @Volatile private var thread: Thread? = null
    @Volatile private var connected = false
    @Volatile private var currentName: String? = null
    @Volatile private var lastStatus = "Starting…"
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        createChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                PrinterStore.setAutoEnabled(this, false)
                shutdown()
                return START_NOT_STICKY
            }
            else -> {
                val address = intent?.getStringExtra(EXTRA_ADDRESS)
                val name = intent?.getStringExtra(EXTRA_NAME)
                if (!address.isNullOrBlank()) {
                    PrinterStore.savePrinter(this, address, name)
                }
                // Restart after the OS kills the service only if auto printing
                // is still switched on.
                if (!PrinterStore.autoEnabled(this) && intent?.action != ACTION_START) {
                    shutdown()
                    return START_NOT_STICKY
                }
                PrinterStore.setAutoEnabled(this, true)
                startInForeground()
                startWorker()
                return START_STICKY
            }
        }
    }

    private fun startInForeground() {
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE,
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun startWorker() {
        synchronized(workerLock) {
            if (active) return
            active = true
            acquireWakeLock()
            thread = Thread({ runLoop() }, "tabled-kot-printer").apply {
                priority = Thread.NORM_PRIORITY
                start()
            }
        }
    }

    private fun runLoop() {
        var backoff = POLL_MS
        while (active) {
            if (!connected) {
                val address = PrinterStore.address(this)
                if (address.isNullOrBlank()) {
                    updateNotification("No printer selected", "Open Printer & KOT settings to choose one.")
                    sleepQuietly(backoff)
                    backoff = min(backoff * 2, MAX_BACKOFF_MS)
                    continue
                }
                val result = JSONObject(
                    BluetoothManager.connect(this, address, PrinterStore.name(this)),
                )
                if (result.optBoolean("ok")) {
                    connected = true
                    currentName = PrinterStore.name(this) ?: address
                    backoff = POLL_MS
                    updateNotification("Connected", "Printing KOTs automatically.")
                } else {
                    connected = false
                    val error = result.optString("error", "Printer offline.")
                    updateNotification("Reconnecting…", error)
                    sleepQuietly(backoff)
                    backoff = min(backoff * 2, MAX_BACKOFF_MS)
                    continue
                }
            }

            try {
                pollOnce()
                backoff = POLL_MS
            } catch (e: Exception) {
                lastStatus = "Network retry"
                updateNotification(
                    if (connected) "Connected · retrying" else "Reconnecting…",
                    "Could not reach Tabled. Retrying shortly.",
                )
                sleepQuietly(backoff)
                backoff = min(backoff * 2, MAX_BACKOFF_MS)
                continue
            }

            sleepQuietly(POLL_MS)
        }
    }

    private fun pollOnce() {
        val cookie = cookieHeader()
        if (cookie.isNullOrBlank()) {
            lastStatus = "Sign in required"
            updateNotification("Sign in required", "Open the Tabled app and sign in to keep printing.")
            sleepQuietly(SLOW_POLL_MS)
            return
        }

        val (code, body) = http(REQUEST_GET, "/api/print/jobs/next", cookie, null)
        if (code == 401) {
            lastStatus = "Session expired"
            updateNotification("Sign in required", "Open the Tabled app and sign in to keep printing.")
            sleepQuietly(SLOW_POLL_MS)
            return
        }
        if (code !in 200..299 || body.isNullOrBlank()) return

        val job = JSONObject(body).optJSONObject("job") ?: return
        val escpos = job.optString("escpos", "")
        val jobId = job.optString("id", "")
        if (escpos.isBlank() || jobId.isBlank()) return

        val kotType = job.optString("kotType", "kot")
        val table = job.optJSONObject("snapshot")?.optString("tableLabel", "") ?: ""
        updateNotification("Printing…", "$kotType KOT${if (table.isNotBlank()) " · $table" else ""}")

        // The manager reconnects and retries once on a stale socket, so a
        // transient failure does not tear down a working connection.
        val printResult = JSONObject(BluetoothManager.print(this, escpos))
        val ok = printResult.optBoolean("ok", false)
        if (!ok) {
            connected = BluetoothManager.isConnected()
            lastStatus = "Print failed"
            updateNotification(
                if (connected) "Connected · last print failed" else "Printer disconnected",
                printResult.optString("error", "Trying to reconnect…"),
            )
        }

        val payload = JSONObject()
            .put("ok", ok)
            .put("error", if (ok) JSONObject.NULL else printResult.optString("error", "Bluetooth print failed."))
            .toString()
        http(REQUEST_POST, "/api/print/jobs/$jobId/result", cookie, payload)

        if (ok) {
            lastStatus = "Connected"
            updateNotification("Connected", "Printing KOTs automatically.")
        }
    }

    private fun cookieHeader(): String? {
        val cookies = CookieManager.getInstance().getCookie(BuildConfig.APP_URL)
        return cookies?.takeIf { it.isNotBlank() }
    }

    private fun http(
        method: String,
        path: String,
        cookie: String,
        payload: String?,
    ): Pair<Int, String?> {
        val connection = (URL(BuildConfig.APP_URL + path).openConnection() as HttpURLConnection)
        return try {
            connection.requestMethod = method
            connection.connectTimeout = 15_000
            connection.readTimeout = 20_000
            connection.setRequestProperty("Cookie", cookie)
            connection.setRequestProperty("Accept", "application/json")
            if (payload != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(payload.toByteArray()) }
            }
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() }
            Pair(code, body)
        } finally {
            connection.disconnect()
        }
    }

    private fun buildNotification(): Notification {
        val open = Intent(this, MainActivity::class.java).apply {
            putExtra("path", "/dashboard/printer")
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val pending = PendingIntent.getActivity(this, 0, open, flags)

        val stop = Intent(this, KotPrinterService::class.java).apply { action = ACTION_STOP }
        val stopPending = PendingIntent.getService(
            this,
            1,
            stop,
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            },
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Tabled KOT printing")
            .setContentText("$lastStatus${currentName?.let { " · $it" } ?: ""}")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(pending)
            .addAction(0, "Stop", stopPending)
            .build()
    }

    private fun updateNotification(title: String, text: String) {
        lastStatus = title
        val manager = getSystemService(NotificationManager::class.java) ?: return
        manager.notify(NOTIFICATION_ID, buildNotification())
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return
        val channel = NotificationChannel(
            CHANNEL_ID,
            "KOT printing",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "Keeps the Bluetooth receipt printer connected in the background."
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
    }

    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) return
        val power = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Tabled:kotPrinter").apply {
            setReferenceCounted(false)
            acquire()
        }
    }

    private fun sleepQuietly(ms: Long) {
        try {
            Thread.sleep(ms)
        } catch (ignored: InterruptedException) {
            // Woken to stop.
        }
    }

    private fun shutdown() {
        synchronized(workerLock) {
            active = false
            thread?.interrupt()
            thread = null
        }
        connected = false
        try {
            BluetoothManager.disconnect()
        } catch (ignored: Exception) {
            // Socket may already be gone.
        }
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (ignored: Exception) {
            // Already released.
        }
        wakeLock = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stopSelf()
    }

    override fun onDestroy() {
        active = false
        thread?.interrupt()
        thread = null
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (ignored: Exception) {
            // Already released.
        }
        wakeLock = null
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "in.co.tabled.app.action.START_KOT"
        const val ACTION_STOP = "in.co.tabled.app.action.STOP_KOT"
        private const val EXTRA_ADDRESS = "address"
        private const val EXTRA_NAME = "name"
        private const val CHANNEL_ID = "kot_printing"
        private const val NOTIFICATION_ID = 4242
        private const val POLL_MS = 4_000L
        private const val SLOW_POLL_MS = 15_000L
        private const val MAX_BACKOFF_MS = 60_000L
        private const val REQUEST_GET = "GET"
        private const val REQUEST_POST = "POST"

        fun start(context: Context, address: String?, name: String?) {
            val intent = Intent(context, KotPrinterService::class.java).apply {
                action = ACTION_START
                if (!address.isNullOrBlank()) putExtra(EXTRA_ADDRESS, address)
                if (!name.isNullOrBlank()) putExtra(EXTRA_NAME, name)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, KotPrinterService::class.java).apply { action = ACTION_STOP }
            try {
                context.startService(intent)
            } catch (ignored: Exception) {
                // Service already stopped.
            }
        }

        fun status(context: Context): String {
            val snapshot = BluetoothManager.snapshot()
            return JSONObject()
                .put("ok", true)
                .put("enabled", PrinterStore.autoEnabled(context))
                .put("connected", BluetoothManager.isConnected())
                .put("state", snapshot.state.wire)
                .put("name", PrinterStore.name(context) ?: JSONObject.NULL)
                .put("address", PrinterStore.address(context) ?: JSONObject.NULL)
                .toString()
        }
    }
}
