package rw.speedcredit.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.google.android.gms.location.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class BackgroundLocationService : Service() {
    private fun trackingPrefs() = EncryptedSharedPreferences.create(this, "tracking_secure", MasterKey.Builder(this).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(), EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV, EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM)
    private lateinit var client: FusedLocationProviderClient
    private val http = OkHttpClient.Builder().callTimeout(12, TimeUnit.SECONDS).build()
    private var token: String = ""
    private var refreshToken: String = ""
    @Volatile private var refreshing = false
    private var callback: LocationCallback? = null
    private val endpoint = "https://speed-credit-api.ahub-api.workers.dev/api/v1/location/update"
    private val jsonType = "application/json; charset=utf-8".toMediaType()

    override fun onCreate() {
        super.onCreate()
        client = LocationServices.getFusedLocationProviderClient(this)
        createChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        token = intent?.getStringExtra("accessToken") ?: trackingPrefs().getString("accessToken", "").orEmpty()
        if (token.isBlank()) { stopSelf(); return START_NOT_STICKY }
        refreshToken = intent?.getStringExtra("refreshToken") ?: getSharedPreferences("tracking", MODE_PRIVATE).getString("refreshToken", "").orEmpty()
        getSharedPreferences("tracking", MODE_PRIVATE).edit().putString("accessToken", token).putString("refreshToken", refreshToken).apply()
        startForeground(4107, notification())
        beginUpdates()
        return START_STICKY
    }

    @Suppress("MissingPermission")
    private fun beginUpdates() {
        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 30_000L)
            .setMinUpdateIntervalMillis(15_000L)
            .setWaitForAccurateLocation(false)
            .build()
        val listener = object : LocationCallback() {
            override fun onLocationResult(result: LocationResult) {
                val location = result.lastLocation ?: return
                val body = JSONObject().put("lat", location.latitude).put("lng", location.longitude)
                    .put("accuracy", location.accuracy).toString().toRequestBody(jsonType)
                val req = Request.Builder().url(endpoint).header("Authorization", "Bearer $token").post(body).build()
                http.newCall(req).enqueue(object : okhttp3.Callback {
                    override fun onFailure(call: okhttp3.Call, e: java.io.IOException) {}
                    override fun onResponse(call: okhttp3.Call, response: okhttp3.Response) { val unauthorized = response.code == 401; response.close(); if (unauthorized) refreshSessionAndRetry(body) }
                })
            }
        }
        callback = listener
        try { client.requestLocationUpdates(request, listener, mainLooper) } catch (_: SecurityException) { stopSelf() }
    }


    private fun refreshSessionAndRetry(locationBody: okhttp3.RequestBody) {
        if (refreshToken.isBlank() || refreshing) return
        refreshing = true
        val refreshBody = JSONObject().put("refreshToken", refreshToken).toString().toRequestBody(jsonType)
        val refreshRequest = Request.Builder()
            .url("https://speed-credit-api.ahub-api.workers.dev/api/v1/auth/refresh")
            .post(refreshBody).build()
        http.newCall(refreshRequest).enqueue(object : okhttp3.Callback {
            override fun onFailure(call: okhttp3.Call, e: java.io.IOException) { refreshing = false }
            override fun onResponse(call: okhttp3.Call, response: okhttp3.Response) {
                val payload = response.body?.string()
                if (!response.isSuccessful || payload.isNullOrBlank()) { response.close(); refreshing = false; return }
                response.close()
                try {
                    val data = JSONObject(payload).getJSONObject("data")
                    refreshing = false
                    token = data.getString("token")
                    refreshToken = data.getString("refreshToken")
                    getSharedPreferences("tracking", MODE_PRIVATE).edit()
                        .putString("accessToken", token).putString("refreshToken", refreshToken).apply()
                    val retry = Request.Builder().url(endpoint).header("Authorization", "Bearer $token").post(locationBody).build()
                    http.newCall(retry).enqueue(object : okhttp3.Callback {
                        override fun onFailure(call: okhttp3.Call, e: java.io.IOException) {}
                        override fun onResponse(call: okhttp3.Call, response: okhttp3.Response) { response.close() }
                    })
                } catch (_: Exception) { refreshing = false }
            }
        })
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            val channel = NotificationChannel("speed_credit_location", "Speed Credit location sharing", NotificationManager.IMPORTANCE_LOW)
            channel.description = "Visible notification while you have enabled background location sharing."
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun notification(): Notification {
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, "speed_credit_location") else Notification.Builder(this)
        return builder.setContentTitle("Speed Credit location sharing is active")
            .setContentText("Your location is being shared with authorized Security Admins. Open Speed Credit to stop.")
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        callback?.let { client.removeLocationUpdates(it) }
        callback = null
        if (token.isNotBlank()) {
            val body = "{}".toRequestBody(jsonType)
            val req = Request.Builder().url("https://speed-credit-api.ahub-api.workers.dev/api/v1/location/stop")
                .header("Authorization", "Bearer $token").post(body).build()
            http.newCall(req).enqueue(object : okhttp3.Callback { override fun onFailure(call: okhttp3.Call, e: java.io.IOException) {}; override fun onResponse(call: okhttp3.Call, response: okhttp3.Response) { response.close() } })
        }
        getSharedPreferences("tracking", MODE_PRIVATE).edit().remove("accessToken").remove("refreshToken").apply()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
