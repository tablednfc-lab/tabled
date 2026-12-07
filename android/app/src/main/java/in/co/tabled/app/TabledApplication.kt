package `in`.co.tabled.app

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build

class TabledApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        appContext = applicationContext
        // Initialise the one shared Bluetooth manager before any Activity or
        // WebView can ask for it, so the bridge is never "not ready".
        BluetoothManager.init(this)
        createNotificationChannel()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return
        val channel = NotificationChannel(
            getString(R.string.orders_channel_id),
            getString(R.string.orders_channel_name),
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = getString(R.string.orders_channel_description)
            enableVibration(true)
        }
        manager.createNotificationChannel(channel)
    }

    companion object {
        /** Application context, set in [onCreate]; used by the BT facade. */
        var appContext: android.content.Context? = null
            private set
    }
}
