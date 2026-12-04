package `in`.co.tabled.app

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStream
import java.util.UUID

/**
 * Bluetooth Classic (RFCOMM/SPP) printing for ESC/POS thermal printers.
 *
 * The web dashboard builds the ESC/POS byte stream and passes it here as
 * base64. This object only manages the socket and writes the bytes, so the
 * ticket layout stays in one place (src/lib/escpos.ts).
 *
 * Only Bluetooth Classic printers that expose the Serial Port Profile are
 * supported. BLE-only printers will not appear or connect.
 */
object BluetoothPrinter {
    private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

    private var socket: BluetoothSocket? = null
    private var output: OutputStream? = null
    private var connectedName: String? = null
    private var connectedAddress: String? = null
    private var lastError: String? = null

    fun adapter(context: Context): BluetoothAdapter? {
        val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        return manager?.adapter
    }

    fun isSupported(context: Context): Boolean = adapter(context) != null

    private fun hasConnectPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
        return context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) ==
            PackageManager.PERMISSION_GRANTED
    }

    private fun error(message: String): String =
        JSONObject().put("ok", false).put("error", message).toString()

    @SuppressLint("MissingPermission")
    fun listPaired(context: Context): String {
        val adapter = adapter(context)
            ?: return error("This device has no Bluetooth adapter.")
        if (!hasConnectPermission(context)) {
            return error("Allow Bluetooth access for Tabled, then scan again.")
        }
        if (!adapter.isEnabled) {
            return error("Turn Bluetooth on, then scan again.")
        }
        return try {
            val printers = JSONArray()
            for (device in adapter.bondedDevices.orEmpty()) {
                val name = try {
                    device.name
                } catch (e: SecurityException) {
                    null
                }
                printers.put(
                    JSONObject()
                        .put("name", name?.takeIf { it.isNotBlank() } ?: "Unknown device")
                        .put("address", device.address),
                )
            }
            JSONObject().put("ok", true).put("printers", printers).toString()
        } catch (e: Exception) {
            error("Could not read paired devices: ${e.message ?: "unknown error"}")
        }
    }

    @SuppressLint("MissingPermission")
    @Synchronized
    fun connect(context: Context, address: String): String {
        val adapter = adapter(context)
            ?: return error("This device has no Bluetooth adapter.")
        if (!hasConnectPermission(context)) {
            return error("Allow Bluetooth access for Tabled, then connect again.")
        }
        if (!adapter.isEnabled) {
            return error("Turn Bluetooth on, then connect again.")
        }

        val device = try {
            adapter.getRemoteDevice(address)
        } catch (e: IllegalArgumentException) {
            return error("That printer address is not valid.")
        }

        disconnectInternal()

        try {
            adapter.cancelDiscovery()
        } catch (e: Exception) {
            // Discovery may already be off; safe to ignore.
        }

        val newSocket = try {
            device.createRfcommSocketToServiceRecord(SPP_UUID)
        } catch (e: Exception) {
            try {
                device.createInsecureRfcommSocketToServiceRecord(SPP_UUID)
            } catch (inner: Exception) {
                lastError = inner.message
                return error("This printer does not support Bluetooth Classic (SPP).")
            }
        }

        return try {
            newSocket.connect()
            socket = newSocket
            output = newSocket.outputStream
            connectedAddress = address
            connectedName = try {
                device.name
            } catch (e: SecurityException) {
                null
            }
            lastError = null
            JSONObject()
                .put("ok", true)
                .put("name", connectedName ?: address)
                .put("address", address)
                .toString()
        } catch (e: Exception) {
            try {
                newSocket.close()
            } catch (ignored: Exception) {
                // Nothing else to do.
            }
            socket = null
            output = null
            connectedAddress = null
            connectedName = null
            lastError = e.message
            error(
                "Could not connect. Make sure the printer is on, paired and in range.",
            )
        }
    }

    @Synchronized
    fun disconnect(): String {
        disconnectInternal()
        return JSONObject().put("ok", true).toString()
    }

    private fun disconnectInternal() {
        try {
            output?.flush()
        } catch (ignored: Exception) {
            // Socket may already be closed.
        }
        try {
            output?.close()
        } catch (ignored: Exception) {
            // Socket may already be closed.
        }
        try {
            socket?.close()
        } catch (ignored: Exception) {
            // Socket may already be closed.
        }
        output = null
        socket = null
        connectedAddress = null
        connectedName = null
    }

    @Synchronized
    fun print(base64: String): String {
        val stream = output
        if (stream == null || socket?.isConnected != true) {
            return error("No Bluetooth printer is connected.")
        }
        val bytes = try {
            Base64.decode(base64, Base64.DEFAULT)
        } catch (e: IllegalArgumentException) {
            return error("The print data was not valid.")
        }
        return try {
            stream.write(bytes)
            stream.flush()
            JSONObject().put("ok", true).toString()
        } catch (e: Exception) {
            lastError = e.message
            disconnectInternal()
            error("Printing failed. Reconnect the printer and try again.")
        }
    }

    @Synchronized
    fun status(): String {
        return JSONObject()
            .put("ok", true)
            .put("connected", socket?.isConnected == true)
            .put("name", connectedName ?: JSONObject.NULL)
            .put("address", connectedAddress ?: JSONObject.NULL)
            .put("error", lastError ?: JSONObject.NULL)
            .toString()
    }

    /** True while a printer socket is open; used by the KOT service status. */
    fun isConnected(): Boolean = socket?.isConnected == true
}
