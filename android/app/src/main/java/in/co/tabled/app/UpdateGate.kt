package `in`.co.tabled.app

import android.app.Activity
import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Checks the server's public version manifest and reports whether a newer build
 * is available.
 *
 * `GET /api/app/version` returns the latest version, the oldest still-allowed
 * version, release notes and the APK's SHA-256. An update is:
 *  - **critical** when the installed versionCode is below `minVersionCode`
 *    (the server also blocks the dashboard, so the user must update), or
 *  - **optional** when a newer version exists but is still allowed.
 *
 * The check fails open: if the network or server is unreachable nothing is
 * reported, so a restaurant is never locked out during an outage.
 */
object UpdateGate {
    private const val TIMEOUT_MS = 8000

    data class UpdateInfo(
        val latestVersion: String,
        val latestVersionCode: Int,
        val apkUrl: String?,
        val releaseNotes: String,
        val apkSha256: String?,
        val critical: Boolean,
    )

    /** Reports the newest available update, or null when already up to date. */
    fun check(context: Context, onResult: (UpdateInfo?) -> Unit) {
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
                val latestVersion = json.optString("latestVersion", "")
                val latestCode = json.optInt("latestVersionCode", 0)
                val minCode = json.optInt("minVersionCode", 0)
                val minVersion = json.optString("minVersion", "")
                val apkUrl = json.optString("apkUrl", "").takeIf { it.isNotBlank() }
                val notes = json.optString("releaseNotes", "")
                val sha = json.optString("apkSha256", "").takeIf { it.isNotBlank() }

                val critical = if (minCode > 0) {
                    BuildConfig.VERSION_CODE < minCode
                } else {
                    minVersion.isNotBlank() &&
                        compareVersions(BuildConfig.VERSION_NAME, minVersion) < 0
                }

                val newer = if (latestCode > 0) {
                    BuildConfig.VERSION_CODE < latestCode
                } else {
                    latestVersion.isNotBlank() &&
                        compareVersions(BuildConfig.VERSION_NAME, latestVersion) < 0
                }

                if (!newer && !critical) {
                    (context as? Activity)?.runOnUiThread { onResult(null) }
                    return@Thread
                }

                val info = UpdateInfo(
                    latestVersion = latestVersion.ifBlank { minVersion },
                    latestVersionCode = if (latestCode > 0) latestCode else 0,
                    apkUrl = apkUrl,
                    releaseNotes = notes,
                    apkSha256 = sha,
                    critical = critical,
                )
                (context as? Activity)?.runOnUiThread { onResult(info) }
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
