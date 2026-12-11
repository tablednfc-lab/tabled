package `in`.co.tabled.app

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Downloads the official release APK, verifies its SHA-256 against the value the
 * server published, then hands it to Android's package installer.
 *
 * Security notes:
 *  - The APK is only installed through the system installer; this class never
 *    installs silently or bypasses Android's "install unknown apps" permission.
 *  - The download is rejected unless its SHA-256 matches the manifest, so a
 *    tampered or truncated file is never offered to the installer.
 *  - Android additionally verifies the APK signature and that it is signed by
 *    the same key as the installed app before upgrading.
 */
object UpdateManager {
    private const val CONNECT_TIMEOUT_MS = 20_000
    private const val READ_TIMEOUT_MS = 30_000

    /** True when this app may prompt the user to install packages (Android 8+). */
    fun canInstall(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
    }

    /** Opens the system screen where the user grants "install unknown apps". */
    fun openInstallPermissionSettings(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        try {
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}"),
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
        } catch (ignored: Exception) {
            // Some OEMs hide this screen; fall back to the app details page.
            try {
                context.startActivity(
                    Intent(
                        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:${context.packageName}"),
                    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                )
            } catch (ignored2: Exception) {
                // Nothing else we can do.
            }
        }
    }

    /**
     * Downloads and verifies [info]'s APK, then launches the installer. Runs the
     * network work on a background thread; [onProgress] and [onError] are
     * delivered on the UI thread.
     */
    fun downloadAndInstall(
        activity: Activity,
        info: UpdateGate.UpdateInfo,
        onProgress: (Int) -> Unit,
        onError: (String) -> Unit,
    ) {
        val url = info.apkUrl
        if (url.isNullOrBlank()) {
            onError("No download link is available. Ask your manager for the update.")
            return
        }
        if (!isTrustedUpdateUrl(url)) {
            onError("This update is not from a trusted Tabled source and was blocked.")
            return
        }

        Thread {
            var file: File? = null
            try {
                val dir = activity.getExternalFilesDir(null) ?: activity.cacheDir
                file = File(dir, "tabled-${info.latestVersion}.apk")
                if (file.exists()) file.delete()

                val connection = (URL(url).openConnection() as HttpURLConnection).apply {
                    connectTimeout = CONNECT_TIMEOUT_MS
                    readTimeout = READ_TIMEOUT_MS
                    instanceFollowRedirects = true
                    setRequestProperty("Accept", "application/octet-stream")
                }

                if (connection.responseCode !in 200..299) {
                    connection.disconnect()
                    activity.runOnUiThread { onError("Download failed (HTTP ${connection.responseCode}).") }
                    return@Thread
                }

                val total = connection.contentLength.toLong()
                var read = 0L
                connection.inputStream.use { input ->
                    file.outputStream().use { output ->
                        val buffer = ByteArray(16 * 1024)
                        var lastPercent = -1
                        while (true) {
                            val count = input.read(buffer)
                            if (count < 0) break
                            output.write(buffer, 0, count)
                            read += count
                            if (total > 0) {
                                val percent = ((read * 100) / total).toInt()
                                if (percent != lastPercent) {
                                    lastPercent = percent
                                    activity.runOnUiThread { onProgress(percent.coerceIn(0, 100)) }
                                }
                            }
                        }
                    }
                }
                connection.disconnect()

                if (total > 0 && read != total) {
                    file.delete()
                    activity.runOnUiThread { onError("Download was incomplete. Please try again.") }
                    return@Thread
                }

                val expected = info.apkSha256?.trim()?.lowercase()
                if (expected.isNullOrBlank() || expected.length != 64) {
                    file.delete()
                    activity.runOnUiThread {
                        onError("This update is missing its security checksum, so it was blocked.")
                    }
                    return@Thread
                }
                val actual = sha256(file)
                if (!actual.equals(expected, ignoreCase = true)) {
                    file.delete()
                    activity.runOnUiThread {
                        onError("The downloaded update failed its security check. Please try again.")
                    }
                    return@Thread
                }

                if (!verifySignature(activity, file)) {
                    file.delete()
                    activity.runOnUiThread {
                        onError("The downloaded update is not signed by Tabled and was blocked.")
                    }
                    return@Thread
                }

                val apk = file
                activity.runOnUiThread { install(activity, apk) }
            } catch (e: Exception) {
                try {
                    file?.delete()
                } catch (ignored: Exception) {
                    // Nothing to clean up.
                }
                activity.runOnUiThread {
                    onError("Could not download the update. Check your connection and try again.")
                }
            }
        }.start()
    }

    private fun install(activity: Activity, apk: File) {
        val uri: Uri = FileProvider.getUriForFile(
            activity,
            "${activity.packageName}.fileprovider",
            apk,
        )
        val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        } else {
            Intent(Intent.ACTION_INSTALL_PACKAGE).apply {
                data = uri
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        }
        activity.startActivity(intent)
    }

    /**
     * Only accept an HTTPS download hosted on the same domain the app itself
     * talks to. This stops a bad manifest (or a compromised response) from
     * pointing the updater at a third-party host.
     */
    private fun isTrustedUpdateUrl(url: String): Boolean {
        val uri = try {
            Uri.parse(url)
        } catch (e: Exception) {
            return false
        }
        if (uri.scheme?.lowercase() != "https") return false
        val allowedHost = Uri.parse(BuildConfig.APP_URL).host?.lowercase() ?: return false
        return uri.host?.lowercase() == allowedHost
    }

    /**
     * Confirms the downloaded APK is the same package and is signed by the same
     * certificate(s) as the installed app before handing it to the installer.
     * Android would also enforce this at install time, but checking here means a
     * tampered or wrong-key file is blocked before the system dialog appears.
     */
    private fun verifySignature(context: Context, apk: File): Boolean {
        return try {
            val pm = context.packageManager
            val archive = archivePackageInfo(pm, apk.absolutePath) ?: return false
            if (archive.packageName != context.packageName) return false
            val archiveCerts = certFingerprints(archive)
            val installed = installedPackageInfo(pm, context.packageName) ?: return false
            val installedCerts = certFingerprints(installed)
            archiveCerts.isNotEmpty() && archiveCerts == installedCerts
        } catch (e: Exception) {
            false
        }
    }

    private fun archivePackageInfo(pm: PackageManager, path: String): PackageInfo? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pm.getPackageArchiveInfo(path, PackageManager.GET_SIGNING_CERTIFICATES)
        } else {
            @Suppress("DEPRECATION")
            pm.getPackageArchiveInfo(path, PackageManager.GET_SIGNATURES)
        }

    private fun installedPackageInfo(pm: PackageManager, packageName: String): PackageInfo? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pm.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        } else {
            @Suppress("DEPRECATION")
            pm.getPackageInfo(packageName, PackageManager.GET_SIGNATURES)
        }

    private fun certFingerprints(info: PackageInfo): Set<String> {
        val signatures: Array<Signature>? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val signingInfo = info.signingInfo ?: return emptySet()
            if (signingInfo.hasMultipleSigners()) {
                signingInfo.apkContentsSigners
            } else {
                signingInfo.signingCertificateHistory
            }
        } else {
            @Suppress("DEPRECATION")
            info.signatures
        }
        return signatures.orEmpty().map { sha256(it.toByteArray()) }.toSet()
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(16 * 1024)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
}
