package com.skillbeacon.scanner

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.ParcelUuid
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class BeaconScanService : Service() {
    private var scanner: BluetoothLeScanner? = null
    private val handler = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private val sightings = mutableMapOf<String, MutableList<Long>>()
    private val lastSeen = mutableMapOf<String, Long>()
    private var baseUrl = ""
    private var token = ""
    private var usn = ""
    private var activeDevice = ""
    private var activeZone = ""
    private var lastNotifiedAt = 0L
    private var lastHeartbeatAt = 0L
    private var lastRssiStatusAt = 0L
    private var lastMatchCount = 0
    private val nameByAddress = mutableMapOf<String, String>()

    private val maintenance = object : Runnable {
        override fun run() {
            val now = System.currentTimeMillis()
            if (activeDevice.isNotBlank() && now - (lastSeen[activeDevice] ?: 0L) > EXIT_AFTER_MS) {
                sendStatus("Beacon range lost. Clearing your previous zone presence.")
                leavePresence()
                activeDevice = ""; activeZone = ""; lastMatchCount = 0
            }
            if (activeDevice.isNotBlank() && now - lastHeartbeatAt >= HEARTBEAT_EVERY_MS) {
                lastHeartbeatAt = now
                sendHeartbeat(activeZone)
            }
            sightings.values.forEach { hits -> hits.removeAll { now - it > SIGHTING_WINDOW_MS } }
            handler.postDelayed(this, 2500L)
        }
    }

    private val scanCallback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) { inspect(result) }
        override fun onBatchScanResults(results: MutableList<ScanResult>) { results.forEach { inspect(it) } }
        override fun onScanFailed(errorCode: Int) { sendStatus("BLE scan failed (code $errorCode). Check Bluetooth and Nearby devices permission.") }
    }

    override fun onCreate() {
        super.onCreate()
        createChannels()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val saved = getSharedPreferences("skillbeacon", MODE_PRIVATE)
        baseUrl = intent?.getStringExtra("baseUrl") ?: saved.getString("baseUrl", baseUrl) ?: baseUrl
        token = intent?.getStringExtra("token") ?: saved.getString("token", token) ?: token
        usn = intent?.getStringExtra("usn") ?: saved.getString("usn", usn) ?: usn
        startForeground(FOREGROUND_ID, makeForegroundNotification("Starting Bluetooth scan…"))
        startBleScan()
        handler.removeCallbacks(maintenance)
        handler.postDelayed(maintenance, 2500L)
        return START_STICKY
    }

    private fun startBleScan() {
        try {
            val manager = getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
            val adapter: BluetoothAdapter? = manager.adapter
            if (adapter == null || !adapter.isEnabled) { sendStatus("Bluetooth is off. Turn on Bluetooth and start scanning again."); stopSelf(); return }
            scanner = adapter.bluetoothLeScanner
            if (scanner == null) { sendStatus("BLE scanner is unavailable on this phone."); stopSelf(); return }
            val filter = ScanFilter.Builder().setServiceUuid(ParcelUuid.fromString(SERVICE_UUID)).build()
            val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) != PackageManager.PERMISSION_GRANTED) {
                sendStatus("Nearby devices / Bluetooth scan permission is missing."); stopSelf(); return
            }
            scanner?.startScan(listOf(filter), settings, scanCallback)
            sendStatus("Scanning for SkillBeacon BLE beacons. Keep this foreground service running.")
            updateForeground("Monitoring 3 campus zones")
        } catch (error: SecurityException) {
            sendStatus("Bluetooth permission error: ${error.message ?: "grant scan permission"}")
            stopSelf()
        } catch (error: Exception) {
            sendStatus("Could not start BLE scanner: ${error.message ?: "unknown error"}")
            stopSelf()
        }
    }

    private fun inspect(result: ScanResult) {
        val address = result.device.address
        val recordName = result.scanRecord?.deviceName
        val deviceName = (recordName ?: nameByAddress[address] ?: try { result.device.name } catch (_: SecurityException) { null }) ?: return
        nameByAddress[address] = deviceName
        val zone = zoneForName(deviceName) ?: return
        val now = System.currentTimeMillis()
        if (result.rssi < MIN_RSSI) {
            if (now - lastRssiStatusAt > 2500L) {
                lastRssiStatusAt = now
                sendStatus("Seeing the ${zoneLabel(zone)} beacon, but the signal is weak (${result.rssi} dBm). Move closer; the zone is confirmed at $MIN_RSSI dBm or stronger.")
            }
            return
        }
        if (activeDevice != deviceName && now - lastRssiStatusAt > 2500L) {
            lastRssiStatusAt = now
            sendStatus("Seeing the ${zoneLabel(zone)} beacon (${result.rssi} dBm). Confirming…")
        }
        lastSeen[deviceName] = now
        val hits = sightings.getOrPut(deviceName) { mutableListOf() }
        hits.removeAll { now - it > SIGHTING_WINDOW_MS }
        hits.add(now)
        if (hits.size < REQUIRED_HITS) return
        if (activeDevice == deviceName) return
        // Avoid rapidly switching between overlapping beacons; wait for a short, stable signal.
        if (activeDevice.isNotBlank() && now - lastNotifiedAt < SWITCH_COOLDOWN_MS) return
        activeDevice = deviceName
        activeZone = zone
        lastNotifiedAt = now
        lastHeartbeatAt = now
        hits.clear()
        val friendly = zoneLabel(zone)
        notifyZone(friendly, "SkillBeacon detected your phone in $friendly.")
        broadcast(ACTION_ZONE, mapOf(EXTRA_ZONE to friendly, EXTRA_ZONE_ID to zone))
        sendStatus("Zone detected: $friendly. Updating your campus presence…")
        postPresence(zone)
    }

    private fun postPresence(zone: String) {
        io.execute {
            try {
                val payload = JSONObject().put("usn", usn).put("zone", zone).put("source", "scanner").toString()
                val conn = (URL("$baseUrl/api/zones/enter").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"; connectTimeout = 5000; readTimeout = 5000; doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Authorization", "Bearer $token")
                }
                conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val responseText = stream.bufferedReader().use { it.readText() }
                if (code in 200..299) {
                    val json = JSONObject(responseText)
                    val count = json.optJSONArray("matches")?.length() ?: 0
                    lastMatchCount = count
                    sendStatus("${zoneLabel(zone)} detected. Presence synced; $count compatible students found here right now.")
                    if (count > 0) notifyZone("$count nearby learning ${if (count == 1) "partner" else "partners"}", "Open SkillBeacon to see compatible students in ${zoneLabel(zone)}.")
                } else {
                    sendStatus("Bluetooth detected ${zoneLabel(zone)}, but the backend rejected presence (HTTP $code). Sign in again in the app if this repeats.")
                }
            } catch (error: Exception) {
                sendStatus("Bluetooth detected ${zoneLabel(zone)}, but the laptop could not be reached. Check Wi-Fi and the address, then walk out of range and back in. ${error.message ?: ""}")
            }
        }
    }

    // Tells the backend this phone is still in the zone, and notices when a new compatible student arrives.
    private fun sendHeartbeat(zone: String) {
        if (baseUrl.isBlank() || token.isBlank() || usn.isBlank() || zone.isBlank()) return
        io.execute {
            try {
                val payload = JSONObject().put("usn", usn).put("zone", zone).toString()
                val conn = (URL("$baseUrl/api/zones/heartbeat").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"; connectTimeout = 4000; readTimeout = 4000; doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Authorization", "Bearer $token")
                }
                conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val responseText = stream.bufferedReader().use { it.readText() }
                conn.disconnect()
                if (code in 200..299) {
                    val count = JSONObject(responseText).optJSONArray("matches")?.length() ?: 0
                    if (count > lastMatchCount) {
                        notifyZone("New learning partner nearby", "Open SkillBeacon to see who is in ${zoneLabel(zone)}.")
                        sendStatus("A new compatible student arrived in ${zoneLabel(zone)} ($count now).")
                    }
                    lastMatchCount = count
                } else if (code == 409) {
                    // The backend forgot this phone (restart or expiry); enter the zone again.
                    postPresence(zone)
                }
            } catch (error: Exception) {
                // A single missed heartbeat is normal on Wi-Fi; the backend only expires presence after about 75 seconds.
            }
        }
    }

    private fun leavePresence() {
        if (baseUrl.isBlank() || token.isBlank() || usn.isBlank()) return
        io.execute {
            try {
                val payload = JSONObject().put("usn", usn).toString()
                val conn = (URL("$baseUrl/api/zones/leave").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"; connectTimeout = 4000; readTimeout = 4000; doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty("Authorization", "Bearer $token")
                }
                conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                val code = conn.responseCode
                if (code !in 200..299) sendStatus("Zone range ended, but the backend did not clear presence (HTTP $code).")
                else sendStatus("Zone presence cleared. Waiting for the next beacon.")
                conn.disconnect()
            } catch (error: Exception) {
                sendStatus("Zone range ended but backend could not be reached to clear presence.")
            }
        }
    }

    private fun notifyZone(title: String, body: String) {
        val manager = getSystemService(NotificationManager::class.java)
        val intent = Intent(this, MainActivity::class.java)
        val pending = PendingIntent.getActivity(this, title.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val notification = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, ALERT_CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(title).setContentText(body).setContentIntent(pending).setAutoCancel(true).setOnlyAlertOnce(true).build()
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this).setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(title).setContentText(body).setContentIntent(pending).setAutoCancel(true).build()
        }
        manager.notify(ALERT_ID, notification)
    }

    private fun makeForegroundNotification(message: String): Notification {
        val pending = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, FOREGROUND_CHANNEL).setSmallIcon(android.R.drawable.stat_sys_data_bluetooth).setContentTitle("SkillBeacon is scanning").setContentText(message).setContentIntent(pending).setOngoing(true).setCategory(Notification.CATEGORY_SERVICE).build()
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this).setSmallIcon(android.R.drawable.stat_sys_data_bluetooth).setContentTitle("SkillBeacon is scanning").setContentText(message).setContentIntent(pending).setOngoing(true).build()
        }
    }

    private fun updateForeground(message: String) {
        getSystemService(NotificationManager::class.java).notify(FOREGROUND_ID, makeForegroundNotification(message))
    }

    private fun createChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel(FOREGROUND_CHANNEL, "Beacon monitoring", NotificationManager.IMPORTANCE_LOW).apply { description = "Persistent status while scanning campus beacons" })
            manager.createNotificationChannel(NotificationChannel(ALERT_CHANNEL, "Zone arrival alerts", NotificationManager.IMPORTANCE_HIGH).apply { description = "Alerts when SkillBeacon detects a campus zone" })
        }
    }

    private fun zoneForName(name: String): String? = when {
        name.startsWith("SkillBeacon-Library", true) -> "LIBRARY_ZONE"
        name.startsWith("SkillBeacon-Lab", true) -> "LAB_ZONE"
        name.startsWith("SkillBeacon-Canteen", true) -> "CANTEEN_ZONE"
        else -> null
    }
    private fun zoneLabel(zone: String): String = when (zone) {
        "LIBRARY_ZONE" -> "Library"
        "LAB_ZONE" -> "Computer Lab"
        "CANTEEN_ZONE" -> "Cafeteria"
        else -> "Campus zone"
    }
    private fun sendStatus(message: String) = broadcast(ACTION_STATUS, mapOf(EXTRA_MESSAGE to message))
    private fun broadcast(action: String, extras: Map<String, String>) {
        val intent = Intent(action).setPackage(packageName)
        extras.forEach { (key, value) -> intent.putExtra(key, value) }
        sendBroadcast(intent)
    }

    override fun onDestroy() {
        handler.removeCallbacks(maintenance)
        try { scanner?.stopScan(scanCallback) } catch (_: Exception) { }
        scanner = null
        if (activeZone.isNotBlank()) leavePresence()
        io.shutdown()
        super.onDestroy()
    }
    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val ACTION_STATUS = "com.skillbeacon.scanner.STATUS"
        const val ACTION_ZONE = "com.skillbeacon.scanner.ZONE"
        const val EXTRA_MESSAGE = "message"
        const val EXTRA_ZONE = "zoneLabel"
        const val EXTRA_ZONE_ID = "zoneId"
        private const val SERVICE_UUID = "8c6f0001-8b7a-4c6d-9e1a-5b2d7f0a0001"
        private const val FOREGROUND_CHANNEL = "skillbeacon_monitoring"
        private const val ALERT_CHANNEL = "skillbeacon_zone_alerts"
        private const val FOREGROUND_ID = 1001
        private const val ALERT_ID = 1002
        private const val MIN_RSSI = -78 // Tune at the real campus; walls and phone antennas change signal strength.
        private const val REQUIRED_HITS = 3
        private const val SIGHTING_WINDOW_MS = 3500L
        private const val EXIT_AFTER_MS = 14000L
        private const val SWITCH_COOLDOWN_MS = 7000L
        private const val HEARTBEAT_EVERY_MS = 25000L
    }
}
