package `in`.co.tabled.app

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStream
import java.util.UUID

/**
 * The single, application-level Bluetooth Classic (RFCOMM/SPP) printer manager.
 *
 * Everything that touches the printer — the WebView bridge (Scan / Connect /
 * Print from the dashboard), the background [KotPrinterService] and the Final
 * Bill button — goes through this one object. There is exactly one socket and
 * one selected printer for the whole app, so KOT and Bill can never fight over
 * or invalidate each other's connection.
 *
 * Key guarantees:
 *  - [connect] is idempotent: reconnecting to the already-open printer is a
 *    no-op, so repeated calls never tear down a working socket.
 *  - [print] self-heals: if the socket is stale it reconnects and retries the
 *    job once, instead of dropping the connection and reporting failure.
 *  - [state] is derived from the real socket, not from "a printer was selected".
 */
object BluetoothManager {
    private const val TAG = "TabledBT"
    private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

    enum class State(val wire: String) {
        NOT_PAIRED("not_paired"),
        PAIRED("paired"),
        SCANNING("scanning"),
        CONNECTING("connecting"),
        CONNECTED("connected"),
        DISCONNECTED("disconnected"),
        RECONNECTING("reconnecting"),
        PRINTING("printing"),
        PRINT_FAILED("print_failed"),
    }

    /** Snapshot handed to listeners and to the WebView. */
    data class Snapshot(
        val state: State,
        val address: String?,
        val name: String?,
        val error: String?,
    ) {
        fun toJson(): JSONObject = JSONObject()
            .put("ok", true)
            .put("state", state.wire)
            .put("connected", state == State.CONNECTED || state == State.PRINTING)
            .put("address", address ?: JSONObject.NULL)
            .put("name", name ?: JSONObject.NULL)
            .put("error", error ?: JSONObject.NULL)
    }

    fun interface Listener {
        fun onStateChanged(snapshot: Snapshot)
    }

    private var appContext: Context? = null

    @Volatile private var state: State = State.DISCONNECTED
    private var socket: BluetoothSocket? = null
    private var output: OutputStream? = null
    private var currentAddress: String? = null
    private var currentName: String? = null
    private var lastError: String? = null

    private val listeners = mutableListOf<Listener>()

    /** Called once from [TabledApplication] so the manager can use Bluetooth. */
    fun init(context: Context) {
        appContext = context.applicationContext
        currentAddress = PrinterStore.address(context)
        currentName = PrinterStore.name(context)
        state = if (currentAddress == null) State.NOT_PAIRED else State.PAIRED
        Log.i(TAG, "manager initialised; saved printer=$currentAddress")
    }

    fun addListener(listener: Listener) {
        synchronized(listeners) { listeners.add(listener) }
        listener.onStateChanged(snapshot())
    }

    fun removeListener(listener: Listener) {
        synchronized(listeners) { listeners.remove(listener) }
    }

    private fun setState(next: State, error: String? = lastError) {
        state = next
        lastError = error
        val snap = snapshot()
        val copy: List<Listener>
        synchronized(listeners) { copy = listeners.toList() }
        for (listener in copy) {
            try {
                listener.onStateChanged(snap)
            } catch (e: Exception) {
                Log.w(TAG, "listener threw: ${e.message}")
            }
        }
    }

    fun snapshot(): Snapshot = Snapshot(state, currentAddress, currentName, lastError)

    // ------------------------------------------------------------------ adapter

    fun adapter(): BluetoothAdapter? {
        val context = appContext ?: return null
        val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        return manager?.adapter
    }

    fun isSupported(): Boolean = adapter() != null

    private fun needsConnectPermission(context: Context): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) !=
            PackageManager.PERMISSION_GRANTED

    private fun needsScanPermission(context: Context): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            context.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) !=
            PackageManager.PERMISSION_GRANTED

    /** "granted" | "denied" | "not_required" — for diagnostics and the UI. */
    fun permissionState(context: Context): String = when {
        needsConnectPermission(context) || needsScanPermission(context) -> "denied"
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> "granted"
        else -> "not_required"
    }

    private fun error(message: String, code: String? = null): String {
        val json = JSONObject().put("ok", false).put("error", message)
        if (code != null) json.put("code", code)
        return json.toString()
    }

    // ------------------------------------------------------------------- scan

    /**
     * Reads already-paired devices. This is "scanning" in the sense the UI
     * needs — Android does not let an app silently enumerate nearby devices
     * without a full discovery cycle, and thermal printers are paired anyway.
     * Never fabricates devices: an empty list is a real, honest result.
     */
    @SuppressLint("MissingPermission")
    fun listPaired(context: Context): String {
        Log.i(TAG, "listPaired requested; permission=${permissionState(context)}")
        val adapter = adapter() ?: return error("This device has no Bluetooth adapter.", "no_adapter")
        if (needsConnectPermission(context)) {
            setState(State.PAIRED, "Bluetooth permission not granted")
            return error(
                "Allow Nearby devices access for Tabled, then scan again.",
                "permission_denied",
            )
        }
        if (!adapter.isEnabled) {
            setState(State.PAIRED, "Bluetooth is off")
            return error("Turn Bluetooth on, then scan again.", "bluetooth_off")
        }
        return try {
            setState(State.SCANNING, null)
            val printers = JSONArray()
            for (device in adapter.bondedDevices.orEmpty()) {
                val name = safeName(device)
                printers.put(
                    JSONObject()
                        .put("name", name ?: "Unknown device")
                        .put("address", device.address),
                )
            }
            if (currentAddress != null) setState(State.PAIRED, null) else setState(State.NOT_PAIRED, null)
            Log.i(TAG, "listPaired found ${printers.length()} paired device(s)")
            JSONObject().put("ok", true).put("printers", printers).toString()
        } catch (e: Exception) {
            Log.w(TAG, "listPaired failed: ${e.message}")
            setState(State.PAIRED, e.message)
            error("Could not read paired devices: ${e.message ?: "unknown error"}", "scan_failed")
        }
    }

    @SuppressLint("MissingPermission")
    private fun safeName(device: BluetoothDevice): String? = try {
        device.name?.takeIf { it.isNotBlank() }
    } catch (e: SecurityException) {
        null
    }

    // ---------------------------------------------------------------- connect

    /**
     * Connects to [address]. Idempotent: if that printer is already open and
     * healthy this returns success without touching the socket, so KOT, Bill
     * and repeated dashboard taps share one connection.
     */
    @Synchronized
    fun connect(context: Context, address: String, name: String? = null): String {
        val adapter = adapter() ?: return error("This device has no Bluetooth adapter.", "no_adapter")
        if (needsConnectPermission(context)) {
            return error("Allow Nearby devices access for Tabled, then connect again.", "permission_denied")
        }
        if (!adapter.isEnabled) {
            return error("Turn Bluetooth on, then connect again.", "bluetooth_off")
        }

        if (address == currentAddress && isAlive()) {
            currentName = name ?: currentName
            setState(State.CONNECTED, null)
            Log.i(TAG, "connect: already connected to $address")
            return okJson()
        }

        val device = try {
            adapter.getRemoteDevice(address)
        } catch (e: IllegalArgumentException) {
            return error("That printer address is not valid.", "bad_address")
        }

        setState(State.CONNECTING, null)
        Log.i(TAG, "connect: opening $address")
        closeSocket()

        try {
            adapter.cancelDiscovery()
        } catch (ignored: Exception) {
            // Discovery may already be off.
        }

        val newSocket = try {
            device.createRfcommSocketToServiceRecord(SPP_UUID)
        } catch (e: Exception) {
            try {
                device.createInsecureRfcommSocketToServiceRecord(SPP_UUID)
            } catch (inner: Exception) {
                setState(State.DISCONNECTED, inner.message)
                return error("This printer does not support Bluetooth Classic (SPP).", "no_spp")
            }
        }

        return try {
            newSocket.connect()
            socket = newSocket
            output = newSocket.outputStream
            currentAddress = address
            currentName = name ?: safeName(device) ?: currentName
            PrinterStore.savePrinter(context, currentAddress, currentName)
            setState(State.CONNECTED, null)
            Log.i(TAG, "connect: success $address")
            okJson()
        } catch (e: Exception) {
            closeQuietly(newSocket)
            socket = null
            output = null
            setState(State.DISCONNECTED, e.message)
            Log.w(TAG, "connect: failed $address: ${e.message}")
            error("Could not connect. Make sure the printer is on, paired and in range.", "connect_failed")
        }
    }

    @Synchronized
    fun disconnect(): String {
        Log.i(TAG, "disconnect requested")
        closeSocket()
        setState(if (currentAddress == null) State.NOT_PAIRED else State.DISCONNECTED, null)
        return okJson()
    }

    // ------------------------------------------------------------------ print

    /**
     * Writes an ESC/POS job. If the socket looks stale (printer power-cycled,
     * phone moved out of range) it reconnects once and retries the job before
     * reporting failure. A failed print no longer destroys a working socket
     * for the other module.
     */
    @Synchronized
    fun print(context: Context, base64: String): String {
        val bytes = try {
            Base64.decode(base64, Base64.DEFAULT)
        } catch (e: IllegalArgumentException) {
            return error("The print data was not valid.", "bad_data")
        }
        val address = currentAddress
            ?: return error("No Bluetooth printer is selected.", "no_printer")

        if (!isAlive()) {
            setState(State.RECONNECTING, "Printer not connected")
            val reconnected = connect(context, address, currentName)
            if (reconnected.contains("\"ok\":false")) return reconnected
        }

        setState(State.PRINTING, null)
        if (writeBytes(bytes)) {
            setState(State.CONNECTED, null)
            return okJson()
        }

        // First write failed — the socket was stale. Reconnect and retry once.
        Log.w(TAG, "print: first attempt failed, reconnecting")
        closeSocket()
        setState(State.RECONNECTING, "Reconnecting to printer")
        if (connect(context, address, currentName).contains("\"ok\":false")) {
            setState(State.PRINT_FAILED, "Could not reconnect to the printer")
            return error("Printing failed. Reconnect the printer and try again.", "print_failed")
        }
        setState(State.PRINTING, null)
        if (writeBytes(bytes)) {
            setState(State.CONNECTED, null)
            Log.i(TAG, "print: succeeded after reconnect")
            return okJson()
        }

        closeSocket()
        setState(State.PRINT_FAILED, "Print failed after reconnect")
        return error("Printing failed. Check the printer is on and try again.", "print_failed")
    }

    private fun writeBytes(bytes: ByteArray): Boolean {
        val stream = output ?: return false
        return try {
            stream.write(bytes)
            stream.flush()
            true
        } catch (e: Exception) {
            Log.w(TAG, "write failed: ${e.message}")
            false
        }
    }

    /** True only when the socket is open and we still hold its output stream. */
    @Synchronized
    fun isAlive(): Boolean = socket?.isConnected == true && output != null

    fun isConnected(): Boolean = isAlive()

    // ----------------------------------------------------------------- status

    fun statusJson(): String = snapshot().toJson().toString()

    // ---------------------------------------------------------------- helpers

    private fun okJson(): String = JSONObject().put("ok", true).toString()

    private fun closeSocket() {
        try {
            output?.flush()
        } catch (ignored: Exception) {
        }
        closeQuietly(output)
        closeQuietly(socket)
        output = null
        socket = null
    }

    private fun closeQuietly(closeable: java.io.Closeable?) {
        try {
            closeable?.close()
        } catch (ignored: Exception) {
        }
    }
}
