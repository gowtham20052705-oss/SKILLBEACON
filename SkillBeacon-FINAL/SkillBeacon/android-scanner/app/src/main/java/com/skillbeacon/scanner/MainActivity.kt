package com.skillbeacon.scanner

import android.Manifest
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val io = Executors.newSingleThreadExecutor()
    private lateinit var baseUrlField: EditText
    private lateinit var usnField: EditText
    private lateinit var passwordField: EditText
    private lateinit var statusText: TextView
    private lateinit var zoneText: TextView
    private lateinit var loginButton: Button
    private lateinit var testButton: Button
    private lateinit var scanButton: Button
    private lateinit var stopButton: Button
    private var authToken: String? = null
    private var usn: String? = null
    private var registeredReceiver = false

    private val stateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                BeaconScanService.ACTION_STATUS -> statusText.text = intent.getStringExtra(BeaconScanService.EXTRA_MESSAGE) ?: "Scanner status updated."
                BeaconScanService.ACTION_ZONE -> {
                    val zone = intent.getStringExtra(BeaconScanService.EXTRA_ZONE) ?: "Campus zone"
                    zoneText.text = "Latest detection: $zone"
                    statusText.text = "Beacon detected. A local notification was sent; the API was updated if reachable."
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildScreen()
        val prefs = getSharedPreferences("skillbeacon", MODE_PRIVATE)
        baseUrlField.setText(prefs.getString("baseUrl", "http://192.168.1.100:5000"))
        usnField.setText(prefs.getString("usn", ""))
        authToken = prefs.getString("token", null)
        usn = prefs.getString("usn", null)
        if (!authToken.isNullOrBlank()) {
            statusText.text = "Signed in. Check that the API address points to the computer running SkillBeacon."
            scanButton.isEnabled = true
        }
    }

    private fun buildScreen() {
        val scroll = ScrollView(this).apply { setBackgroundColor(Color.rgb(246, 248, 252)) }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(22), dp(25), dp(22), dp(30))
            setBackgroundColor(Color.rgb(246, 248, 252))
        }
        scroll.addView(root)
        val brand = text("S•  skillbeacon", 21, Color.WHITE, true).apply { setPadding(dp(17), dp(17), dp(17), dp(17)); setBackgroundColor(Color.rgb(17, 26, 48)) }
        root.addView(brand, matchWrap())
        root.addView(space(20))
        root.addView(text("WIRELESS CAMPUS DETECTION", 10, Color.rgb(69, 121, 110), true))
        root.addView(space(8))
        root.addView(text("Your phone becomes the scanner.", 25, Color.rgb(28, 41, 65), true))
        root.addView(space(7))
        root.addView(text("This optional Android companion scans for your three ESP32 BLE beacons while its foreground service is running. The boards only need power; they do not need a USB data connection to a laptop.", 14, Color.rgb(105, 119, 141), false))
        root.addView(space(22))
        root.addView(label("BACKEND ADDRESS · LAPTOP IP, NOT LOCALHOST"))
        baseUrlField = edit("http://192.168.1.100:5000", false).apply { inputType = 0x00000011; setSingleLine(true) }
        root.addView(baseUrlField, matchWrap())
        root.addView(space(6))
        root.addView(text("Use the address shown as “Phone app URL” in the backend window. It can change when the laptop reconnects to Wi-Fi.", 11, Color.rgb(128, 140, 159), false))
        root.addView(space(8))
        testButton = button("Test connection to laptop", Color.WHITE, Color.rgb(31, 43, 70))
        root.addView(testButton, matchWrap())
        root.addView(space(12))
        root.addView(label("UNIVERSITY SEAT NUMBER"))
        usnField = edit("e.g. 1XX23CS001", false).apply { setSingleLine(true); inputType = 0x00001001 }
        root.addView(usnField, matchWrap())
        root.addView(space(12))
        root.addView(label("PASSWORD"))
        passwordField = edit("Your SkillBeacon password", true).apply { setSingleLine(true) }
        root.addView(passwordField, matchWrap())
        root.addView(space(16))
        loginButton = button("Sign in to SkillBeacon", Color.rgb(31, 43, 70), Color.WHITE)
        root.addView(loginButton, matchWrap())
        root.addView(space(9))
        scanButton = button("Start wireless zone scanning", Color.rgb(155, 247, 211), Color.rgb(17, 42, 46)).apply { isEnabled = false }
        root.addView(scanButton, matchWrap())
        root.addView(space(8))
        stopButton = button("Stop scanner", Color.WHITE, Color.rgb(80, 93, 115))
        root.addView(stopButton, matchWrap())
        root.addView(space(18))
        val statusCard = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(16), dp(15), dp(16), dp(15)); setBackgroundColor(Color.WHITE) }
        statusText = text("1. Connect your phone and laptop to the same Wi-Fi.\n2. Tap “Test connection to laptop”.\n3. Sign in.\n4. Start scanning and allow Bluetooth/notification permissions.", 13, Color.rgb(87, 103, 127), false)
        zoneText = text("No zone detected yet", 13, Color.rgb(31, 126, 94), true)
        statusCard.addView(label("SCANNER STATUS")); statusCard.addView(space(7)); statusCard.addView(statusText); statusCard.addView(space(12)); statusCard.addView(zoneText)
        root.addView(statusCard, matchWrap())
        root.addView(space(16))
        root.addView(text("DEMO TIP", 10, Color.rgb(101, 106, 205), true))
        root.addView(space(5))
        root.addView(text("Power each ESP32 from a phone power bank or wall adapter. Keep the scanner phone with you and walk between adjacent rooms. Tune the RSSI threshold in BeaconScanService.kt after a real test—walls and phones affect Bluetooth range.", 12, Color.rgb(128, 140, 159), false))
        setContentView(scroll)

        loginButton.setOnClickListener { login() }
        testButton.setOnClickListener { testConnection() }
        scanButton.setOnClickListener { requestScanPermissionsThenStart() }
        stopButton.setOnClickListener { stopService(Intent(this, BeaconScanService::class.java)); statusText.text = "Scanner stopped."; scanButton.isEnabled = true }
    }

    private fun login() {
        val base = baseUrlField.text.toString().trim().trimEnd('/')
        val seat = usnField.text.toString().trim().uppercase()
        val password = passwordField.text.toString()
        if (!base.startsWith("http://") && !base.startsWith("https://")) { statusText.text = "Enter a valid backend URL starting with http:// or https://"; return }
        if (seat.isBlank() || password.isBlank()) { statusText.text = "Enter your seat number and password."; return }
        loginButton.isEnabled = false
        statusText.text = "Signing in…"
        io.execute {
            try {
                val payload = JSONObject().put("usn", seat).put("password", password).toString()
                val conn = (URL("$base/api/auth/login").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"; connectTimeout = 6000; readTimeout = 6000; doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                }
                conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                val code = conn.responseCode
                val body = (if (code in 200..299) conn.inputStream else conn.errorStream).bufferedReader().use { it.readText() }
                val response = JSONObject(body)
                if (code !in 200..299) throw IllegalStateException(response.optString("error", "Login failed."))
                val token = response.optString("token", "")
                if (token.isBlank()) throw IllegalStateException("The server did not return a token.")
                authToken = token; usn = seat
                getSharedPreferences("skillbeacon", MODE_PRIVATE).edit().putString("baseUrl", base).putString("usn", seat).putString("token", token).apply()
                runOnUiThread { statusText.text = "Signed in as $seat. Start wireless scanning when ready."; scanButton.isEnabled = true; loginButton.isEnabled = true; passwordField.setText("") }
            } catch (error: Exception) {
                val message = if (error is java.io.IOException) explainNetworkError(base, error) else "Sign-in failed: ${error.message ?: "check the API address and credentials"}"
                runOnUiThread { statusText.text = message; loginButton.isEnabled = true }
            }
        }
    }

    private fun testConnection() {
        val base = baseUrlField.text.toString().trim().trimEnd('/')
        if (!base.startsWith("http://") && !base.startsWith("https://")) { statusText.text = "Enter a valid backend URL starting with http:// or https://"; return }
        testButton.isEnabled = false
        statusText.text = "Testing $base/api/health …"
        io.execute {
            try {
                val conn = (URL("$base/api/health").openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"; connectTimeout = 5000; readTimeout = 5000
                }
                val code = conn.responseCode
                val body = (if (code in 200..299) conn.inputStream else conn.errorStream).bufferedReader().use { it.readText() }
                conn.disconnect()
                val reachable = code in 200..299 && body.contains("SkillBeacon")
                val message = if (reachable) "Connected. The laptop backend is reachable. Now sign in." else "Reached $base but the reply was not the SkillBeacon backend (HTTP $code). Check the address and port number."
                runOnUiThread { statusText.text = message; testButton.isEnabled = true }
            } catch (error: Exception) {
                runOnUiThread { statusText.text = explainNetworkError(base, error); testButton.isEnabled = true }
            }
        }
    }

    private fun explainNetworkError(base: String, error: Exception): String {
        val detail = error.message ?: error.javaClass.simpleName
        return when (error) {
            is java.net.SocketTimeoutException ->
                "Timed out reaching $base.\nMost common causes:\n1. Windows Firewall is blocking port 5000 on the laptop (run ALLOW-PHONE-ACCESS.bat as administrator).\n2. The laptop address changed; copy the current “Phone app URL” from the backend window.\n3. Phone and laptop are not on the same Wi-Fi (guest Wi-Fi or mobile data will not work)."
            is java.net.ConnectException ->
                "Connection to $base was refused or unreachable.\nCheck that the backend is running (npm.cmd run dev in skillbeacon-server), the port is 5000, and the phone is on the same Wi-Fi as the laptop.\nDetail: $detail"
            is java.net.UnknownHostException ->
                "The address in $base could not be found. Use the laptop's IPv4 address, for example http://192.168.1.6:5000, not a computer name."
            else ->
                "Could not reach $base.\nDetail: $detail"
        }
    }

    private fun hasBlePermissions(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED &&
                checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
        } else {
            checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun requestScanPermissionsThenStart() {
        val missing = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) != PackageManager.PERMISSION_GRANTED) missing += Manifest.permission.BLUETOOTH_SCAN
            if (checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) missing += Manifest.permission.BLUETOOTH_CONNECT
        } else if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) missing += Manifest.permission.ACCESS_FINE_LOCATION
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) missing += Manifest.permission.POST_NOTIFICATIONS
        if (missing.isNotEmpty()) { requestPermissions(missing.toTypedArray(), REQUEST_PERMISSIONS); return }
        startScanner()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_PERMISSIONS) {
            if (hasBlePermissions()) startScanner()
            else statusText.text = "Bluetooth (Nearby devices) permission is required to scan. Allow it, then tap Start again."
        }
    }

    private fun startScanner() {
        val base = baseUrlField.text.toString().trim().trimEnd('/')
        val token = authToken
        val seat = usn ?: usnField.text.toString().trim().uppercase()
        if (token.isNullOrBlank() || seat.isBlank()) { statusText.text = "Sign in first so the scanner can update your SkillBeacon presence."; return }
        getSharedPreferences("skillbeacon", MODE_PRIVATE).edit().putString("baseUrl", base).putString("usn", seat).apply()
        val intent = Intent(this, BeaconScanService::class.java).apply { putExtra("baseUrl", base); putExtra("token", token); putExtra("usn", seat) }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(intent) else startService(intent)
        statusText.text = "Scanner starting. Keep the persistent SkillBeacon notification visible; it indicates the phone is monitoring nearby ESP32s."
        scanButton.isEnabled = false
    }

    override fun onStart() {
        super.onStart()
        if (!registeredReceiver) {
            val filter = IntentFilter().apply { addAction(BeaconScanService.ACTION_STATUS); addAction(BeaconScanService.ACTION_ZONE) }
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(stateReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                @Suppress("DEPRECATION")
                registerReceiver(stateReceiver, filter)
            }
            registeredReceiver = true
        }
    }

    override fun onStop() {
        if (registeredReceiver) { unregisterReceiver(stateReceiver); registeredReceiver = false }
        super.onStop()
    }

    private fun label(value: String) = text(value, 10, Color.rgb(119, 132, 153), true).apply { letterSpacing = .06f }
    private fun edit(hint: String, password: Boolean): EditText = EditText(this).apply {
        this.hint = hint; textSize = 14f; setTextColor(Color.rgb(35, 47, 70)); setHintTextColor(Color.rgb(154, 164, 181))
        setPadding(dp(13), dp(8), dp(13), dp(8)); setBackgroundColor(Color.WHITE)
        if (password) inputType = 0x00000081
    }
    private fun button(value: String, bg: Int, fg: Int) = Button(this).apply {
        text = value; textSize = 13f; isAllCaps = false; setTextColor(fg); setBackgroundColor(bg); minHeight = dp(48)
    }
    private fun text(value: String, size: Int, color: Int, bold: Boolean) = TextView(this).apply {
        text = value; textSize = size.toFloat(); setTextColor(color); if (bold) setTypeface(typeface, Typeface.BOLD); gravity = Gravity.START; setLineSpacing(dp(3).toFloat(), 1f)
    }
    private fun space(height: Int) = View(this).apply { layoutParams = LinearLayout.LayoutParams(1, dp(height)) }
    private fun matchWrap() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    companion object { private const val REQUEST_PERMISSIONS = 71 }
}
