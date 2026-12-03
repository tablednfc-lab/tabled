package `in`.co.tabled.app

import android.app.Activity
import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Blocks the app when the server says this build is too old.
 *
 * The server exposes `GET /api/app/version`. If the installed versionCode is
 * below `minVersionCode` the caller shows a full-screen update prompt.
 *
 * The check fails open: if the network or server is unreachable the app keeps
 * working, so a restaurant is never locked out during an outage.
 */
object UpdateGate {
    private const val TIMEOUT_MS = 8000

    data class Outdated(val latestVersion: String, val apkUrl: String?)

    fun check(context: Context, onOutdated: (Outdated) -> Unit) {
        Thread {
            try {
                val connection = (URL("${BuildConfig.APP_URL}/api/app/version").openConnection()
                    as HttpURLConnection).apply {
                    connectTimeout = TIMEOUT_MS
                    readTimeout = TIMEOUT_MS
                    setRequestProperty(
                        "User-Agent",
                        "TabledApp/${BuildConfig.VERSION_NAME};code=${BuildConfig.VERSION_CODE}",
                    )
                }

                if (connection.responseCode != 200) {
                    connection.disconnect()
                    return@Thread
                }

                val body = connection.inputStream.bufferedReader().use { it.readText() }
                connection.disconnect()

                val json = JSONObject(body)
                val minCode = json.optInt("minVersionCode", 0)
                val minVersion = json.optString("minVersion", "")
                val latestVersion = json.optString("latestVersion", "")

                val outdated = if (minCode > 0) {
                    BuildConfig.VERSION_CODE < minCode
                } else {
                    minVersion.isNotBlank() &&
                        compareVersions(BuildConfig.VERSION_NAME, minVersion) < 0
                }

                if (outdated) {
                    val apkUrl = json.optString("apkUrl", "").takeIf { it.isNotBlank() }
                    val label = latestVersion.ifBlank { minVersion }
                    (context as? Activity)?.runOnUiThread {
                        onOutdated(Outdated(label, apkUrl))
                    }
                }
            } catch (e: Exception) {
                // Fail open: no network, bad JSON or a server error must not block.
            }
        }.start()
    }

    private fun compareVersions(current: String, minimum: String): Int {
        val a = current.split(".").mapNotNull { it.toIntOrNull() }
        val b = minimum.split(".").mapNotNull { it.toIntOrNull() }
        for (index in 0 until maxOf(a.size, b.size)) {
            val left = a.getOrElse(index) { 0 }
            val right = b.getOrElse(index) { 0 }
            if (left != right) return if (left < right) -1 else 1
        }
        return 0
    }
}
