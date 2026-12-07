package `in`.co.tabled.app

import android.content.Context

/**
 * Backwards-compatible facade over [BluetoothManager].
 *
 * All Bluetooth state now lives in the single [BluetoothManager] so KOT and
 * Final Bill share one socket. This object remains only so older call sites and
 * the WebView bridge keep compiling; new code should use [BluetoothManager].
 */
@Deprecated("Use BluetoothManager", ReplaceWith("BluetoothManager"))
object BluetoothPrinter {
    fun isSupported(context: Context): Boolean = BluetoothManager.isSupported()

    fun listPaired(context: Context): String = BluetoothManager.listPaired(context)

    fun connect(context: Context, address: String): String =
        BluetoothManager.connect(context, address)

    fun disconnect(): String = BluetoothManager.disconnect()

    fun print(base64: String): String {
        val context = TabledApplication.appContext
            ?: return "{\"ok\":false,\"error\":\"The app is not ready yet.\"}"
        return BluetoothManager.print(context, base64)
    }

    fun status(): String = BluetoothManager.statusJson()

    fun isConnected(): Boolean = BluetoothManager.isConnected()
}
