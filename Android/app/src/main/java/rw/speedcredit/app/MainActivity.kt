package rw.speedcredit.app

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebResourceRequest
import android.content.ActivityNotFoundException
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import android.content.pm.PackageManager

class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private var pendingToken: String? = null
    private var pendingRefreshToken: String = ""

    private val permissionLauncher = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        continueIfAllowed()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                if (uri.scheme == "https" && uri.host == "speed-credit.onrender.com") return false
                return try { startActivity(Intent(Intent.ACTION_VIEW, uri)); true } catch (_: ActivityNotFoundException) { true }
            }
        }
        web.webChromeClient = WebChromeClient()
        web.addJavascriptInterface(Bridge(), "SpeedCreditNative")
        setContentView(web)
        web.loadUrl("https://speed-credit.onrender.com")
    }

    private fun hasLocationPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
        ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun continueIfAllowed() {
        if (!hasLocationPermission()) { pendingToken = null; return }
        if (Build.VERSION.SDK_INT >= 29 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_BACKGROUND_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
            return
        }
        val token = pendingToken ?: return
        pendingToken = null
        ContextCompat.startForegroundService(this, Intent(this, BackgroundLocationService::class.java).putExtra("accessToken", token).putExtra("refreshToken", pendingRefreshToken))
    }

    inner class Bridge {
        @JavascriptInterface fun startTracking(token: String, refreshToken: String) {
            runOnUiThread {
                if (token.isBlank()) return@runOnUiThread
                pendingToken = token
                pendingRefreshToken = refreshToken
                val missing = mutableListOf<String>()
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) missing.add(Manifest.permission.ACCESS_FINE_LOCATION)
                if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) missing.add(Manifest.permission.POST_NOTIFICATIONS)
                if (missing.isNotEmpty()) permissionLauncher.launch(missing.toTypedArray()) else continueIfAllowed()
            }
        }
        @JavascriptInterface fun stopTracking() {
            runOnUiThread { stopService(Intent(this@MainActivity, BackgroundLocationService::class.java)) }
        }
    }

    override fun onDestroy() {
        web.removeJavascriptInterface("SpeedCreditNative")
        web.destroy()
        super.onDestroy()
    }
}
