package `in`.co.tabled.app

import android.content.Context

/**
 * Remembers which version the user chose to skip with "Remind me later", so the
 * optional-update prompt is not shown again until a newer version is released.
 */
object UpdateStore {
    private const val PREFS = "tabled_update"
    private const val KEY_DISMISSED_CODE = "dismissed_code"

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun dismissedCode(context: Context): Int =
        prefs(context).getInt(KEY_DISMISSED_CODE, 0)

    fun remindLater(context: Context, versionCode: Int) {
        prefs(context).edit().putInt(KEY_DISMISSED_CODE, versionCode).apply()
    }

    fun clear(context: Context) {
        prefs(context).edit().remove(KEY_DISMISSED_CODE).apply()
    }
}
