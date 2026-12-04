package `in`.co.tabled.app

import android.content.Context

/**
 * Persists the printer the restaurant chose, plus whether automatic KOT
 * printing is switched on. SharedPreferences (not the web page) is the source
 * of truth for the background [KotPrinterService], so printing survives
 * navigation, page reloads and the WebView being torn down.
 */
object PrinterStore {
    private const val PREFS = "tabled_printer"
    private const val KEY_ADDRESS = "address"
    private const val KEY_NAME = "name"
    private const val KEY_AUTO = "auto_enabled"

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun address(context: Context): String? =
        prefs(context).getString(KEY_ADDRESS, null)?.takeIf { it.isNotBlank() }

    fun name(context: Context): String? =
        prefs(context).getString(KEY_NAME, null)?.takeIf { it.isNotBlank() }

    fun autoEnabled(context: Context): Boolean = prefs(context).getBoolean(KEY_AUTO, false)

    fun savePrinter(context: Context, address: String?, name: String?) {
        prefs(context).edit().apply {
            if (address.isNullOrBlank()) {
                remove(KEY_ADDRESS)
                remove(KEY_NAME)
            } else {
                putString(KEY_ADDRESS, address)
                putString(KEY_NAME, name ?: address)
            }
        }.apply()
    }

    fun setAutoEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_AUTO, enabled).apply()
    }
}
