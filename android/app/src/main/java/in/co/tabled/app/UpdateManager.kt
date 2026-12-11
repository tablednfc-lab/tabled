package `in`.co.tabled.app

import android.content.Context
import android.content.Intent
import android.net.Uri

/**
 * Opens the official Tabled release download in the user's browser.
 *
 * The app deliberately does NOT download or install APK files itself. Package
 * installation is handled entirely by the browser and Android's package
 * installer, so this app never contains code that downloads and installs apps.
 * That behaviour matches Google Play Protect's "hostile downloader" heuristic
 * even when the downloaded file is only this app's own update, so the in-app
 * installer was removed in favour of the standard browser flow.
 *
 * The user still gets a clear update prompt; tapping it opens the signed
 * release URL in the browser, where Android's normal install confirmation runs.
 */
object UpdateManager {
    /** Opens [url] in the system browser when it is an official HTTPS Tabled URL. */
    fun openDownload(context: Context, url: String?): Boolean {
        val uri = trustedUri(url) ?: return false
        return try {
            context.startActivity(
                Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
            true
        } catch (e: Exception) {
            false
        }
    }

    /**
     * Only allow HTTPS links on the same host the app itself talks to, so a bad
     * version manifest cannot send users to an unrelated download host.
     */
    private fun trustedUri(url: String?): Uri? {
        if (url.isNullOrBlank()) return null
        val uri = try {
            Uri.parse(url)
        } catch (e: Exception) {
            return null
        }
        if (uri.scheme?.lowercase() != "https") return null
        val allowedHost = Uri.parse(BuildConfig.APP_URL).host?.lowercase() ?: return null
        return if (uri.host?.lowercase() == allowedHost) uri else null
    }
}