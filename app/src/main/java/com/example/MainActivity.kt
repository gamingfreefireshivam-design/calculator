package com.example

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color as AndroidColor
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.print.PrintAttributes
import android.print.PrintManager
import android.util.Base64
import android.util.Log
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.FileProvider
import java.io.ByteArrayInputStream
import java.io.File
import java.net.URLDecoder
import org.json.JSONObject

class MainActivity : ComponentActivity() {

  private var webView: WebView? = null
  private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
  private var pendingExportBytes: ByteArray? = null

  private lateinit var filePickerLauncher: ActivityResultLauncher<Array<String>>
  private lateinit var createDocumentLauncher: ActivityResultLauncher<String>

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT)
    )

    filePickerLauncher =
      registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val callback = fileUploadCallback
        fileUploadCallback = null
        if (callback != null) {
          if (uri != null) {
            callback.onReceiveValue(arrayOf(uri))
          } else {
            callback.onReceiveValue(null)
          }
        }
      }

    createDocumentLauncher =
      registerForActivityResult(ActivityResultContracts.CreateDocument("*/*")) { uri ->
        val bytes = pendingExportBytes
        pendingExportBytes = null
        if (uri != null && bytes != null) {
          try {
            contentResolver.openOutputStream(uri)?.use { stream ->
              stream.write(bytes)
              stream.flush()
            }
            notifyJsSaveResult(true, "Saved to device")
          } catch (e: Exception) {
            Log.e(TAG, "Failed saving document", e)
            notifyJsSaveResult(false, "Could not save file")
          }
        } else {
          notifyJsSaveResult(false, "Save cancelled")
        }
      }

    setContent {
      LifeProofShell(
        onWebViewCreated = { created -> webView = created },
        onBackRequested = { handleBackNavigation() }
      )
    }
  }

  override fun onPause() {
    super.onPause()
    webView?.evaluateJavascript(
      "window.__lifeproofOnBackground && window.__lifeproofOnBackground();",
      null
    )
  }

  private fun handleBackNavigation() {
    val currentWebView = webView
    if (currentWebView == null) {
      finish()
      return
    }
    currentWebView.evaluateJavascript(
      "(function(){ return window.__lifeproofHandleBack ? window.__lifeproofHandleBack() : false; })()"
    ) { result ->
      if (result != "true") {
        finish()
      }
    }
  }

  private fun notifyJsSaveResult(success: Boolean, message: String) {
    val safeMsg = JSONObject.quote(message)
    webView?.post {
      webView?.evaluateJavascript(
        "window.__onAndroidSaveResult && window.__onAndroidSaveResult($success, $safeMsg);",
        null
      )
    }
  }

  private fun notifyJsBiometricResult(success: Boolean, message: String) {
    val safeMsg = JSONObject.quote(message)
    webView?.post {
      webView?.evaluateJavascript(
        "window.__onAndroidBiometricResult && window.__onAndroidBiometricResult($success, $safeMsg);",
        null
      )
    }
  }

  @Composable
  private fun LifeProofShell(
    onWebViewCreated: (WebView) -> Unit,
    onBackRequested: () -> Unit
  ) {
    BackHandler { onBackRequested() }

    Box(
      modifier = Modifier
        .fillMaxSize()
        .background(Color(0xFF07080A))
        .windowInsetsPadding(WindowInsets.safeDrawing)
        .imePadding()
    ) {
      AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx -> createLifeProofWebView(ctx, onWebViewCreated) }
      )
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  private fun createLifeProofWebView(
    context: Context,
    onWebViewCreated: (WebView) -> Unit
  ): WebView {
    return WebView(context).apply {
      layoutParams =
        ViewGroup.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT
        )
      setBackgroundColor(AndroidColor.parseColor("#07080A"))
      overScrollMode = WebView.OVER_SCROLL_NEVER

      settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = true
        databaseEnabled = true
        allowFileAccess = false
        allowContentAccess = true
        mediaPlaybackRequiresUserGesture = false
        builtInZoomControls = false
        displayZoomControls = false
        useWideViewPort = true
        loadWithOverviewMode = true
        cacheMode = WebSettings.LOAD_DEFAULT
      }

      addJavascriptInterface(LifeProofAndroidBridge(), "LifeProofNative")

      webViewClient =
        object : WebViewClient() {
          override fun shouldInterceptRequest(
            view: WebView?,
            request: WebResourceRequest?
          ): WebResourceResponse? {
            val url = request?.url ?: return null
            if (url.host == APP_HOST && url.scheme == "https") {
              val rawPath = url.path?.trimStart('/') ?: ""
              val cleanPath = normalizeAssetPath(rawPath.ifEmpty { "index.html" })
              return serveLocalAsset(context, cleanPath)
            }
            // Offline-first enforcement: block unexpected external network calls
            return WebResourceResponse(
              "text/plain",
              "utf-8",
              403,
              "Offline Vault Mode",
              mapOf("Cache-Control" to "no-store"),
              ByteArrayInputStream(ByteArray(0))
            )
          }

          override fun shouldOverrideUrlLoading(
            view: WebView?,
            request: WebResourceRequest?
          ): Boolean {
            val uri = request?.url ?: return false
            val scheme = uri.scheme?.lowercase() ?: return false
            if (scheme == "tel" || scheme == "mailto") {
              try {
                val action = if (scheme == "tel") Intent.ACTION_DIAL else Intent.ACTION_SENDTO
                startActivity(Intent(action, uri))
              } catch (e: Exception) {
                Log.e(TAG, "Unable to open external URI: $uri", e)
              }
              return true
            }
            if (uri.host == APP_HOST) {
              return false
            }
            return true
          }
        }

      webChromeClient =
        object : WebChromeClient() {
          override fun onShowFileChooser(
            webView: WebView?,
            filePathCallback: ValueCallback<Array<Uri>>?,
            fileChooserParams: FileChooserParams?
          ): Boolean {
            fileUploadCallback?.onReceiveValue(null)
            fileUploadCallback = filePathCallback
            val acceptTypes =
              fileChooserParams
                ?.acceptTypes
                ?.filter { it.isNotBlank() }
                ?.takeIf { it.isNotEmpty() }
                ?.toTypedArray() ?: arrayOf("*/*")
            try {
              filePickerLauncher.launch(acceptTypes)
            } catch (e: Exception) {
              Log.e(TAG, "File chooser failed", e)
              fileUploadCallback = null
              return false
            }
            return true
          }

          override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
            if (consoleMessage != null) {
              Log.d(
                TAG,
                "[JS ${consoleMessage.messageLevel()}] ${consoleMessage.message()} (${consoleMessage.sourceId()}:${consoleMessage.lineNumber()})"
              )
            }
            return true
          }
        }

      onWebViewCreated(this)
      loadUrl("https://$APP_HOST/index.html")
    }
  }

  private fun normalizeAssetPath(path: String): String {
    val decoded =
      try {
        URLDecoder.decode(path, "UTF-8")
      } catch (_: Exception) {
        path
      }
    val segments =
      decoded.split('/').filter { it.isNotBlank() && it != "." && it != ".." }
    return if (segments.isEmpty()) "index.html" else segments.joinToString("/")
  }

  private fun serveLocalAsset(context: Context, assetPath: String): WebResourceResponse {
    return try {
      val stream = context.assets.open(assetPath)
      val mimeType = resolveMimeType(assetPath)
      val encoding =
        if (
          mimeType.startsWith("text/") ||
            mimeType.contains("javascript") ||
            mimeType.contains("json") ||
            mimeType.contains("svg")
        ) {
          "utf-8"
        } else {
          null
        }
      WebResourceResponse(
        mimeType,
        encoding,
        200,
        "OK",
        mapOf(
          "Access-Control-Allow-Origin" to "https://$APP_HOST",
          "Cache-Control" to "no-cache"
        ),
        stream
      )
    } catch (_: Exception) {
      // Fallback to index.html for SPA routes without file extensions
      if (!assetPath.contains('.')) {
        return try {
          WebResourceResponse(
            "text/html",
            "utf-8",
            200,
            "OK",
            mapOf("Cache-Control" to "no-cache"),
            context.assets.open("index.html")
          )
        } catch (_: Exception) {
          notFoundResponse()
        }
      }
      notFoundResponse()
    }
  }

  private fun notFoundResponse(): WebResourceResponse =
    WebResourceResponse(
      "text/plain",
      "utf-8",
      404,
      "Not Found",
      mapOf("Cache-Control" to "no-store"),
      ByteArrayInputStream(ByteArray(0))
    )

  private fun resolveMimeType(path: String): String {
    val lower = path.lowercase()
    return when {
      lower.endsWith(".html") -> "text/html"
      lower.endsWith(".css") -> "text/css"
      lower.endsWith(".js") || lower.endsWith(".mjs") -> "application/javascript"
      lower.endsWith(".json") -> "application/json"
      lower.endsWith(".webmanifest") -> "application/manifest+json"
      lower.endsWith(".svg") -> "image/svg+xml"
      lower.endsWith(".png") -> "image/png"
      lower.endsWith(".jpg") || lower.endsWith(".jpeg") -> "image/jpeg"
      lower.endsWith(".webp") -> "image/webp"
      lower.endsWith(".woff2") -> "font/woff2"
      lower.endsWith(".txt") -> "text/plain"
      else -> "application/octet-stream"
    }
  }

  inner class LifeProofAndroidBridge {

    @JavascriptInterface
    fun isAndroidApp(): Boolean = true

    @JavascriptInterface
    fun isBiometricAvailable(): Boolean {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val bm = getSystemService(BiometricManager::class.java) ?: return false
        return bm.canAuthenticate() == BiometricManager.BIOMETRIC_SUCCESS
      }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        return packageManager.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT)
      }
      return false
    }

    @JavascriptInterface
    fun authenticateBiometric(title: String, subtitle: String) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P || !isBiometricAvailable()) {
        notifyJsBiometricResult(false, "Biometrics not available on this device")
        return
      }
      runOnUiThread {
        try {
          val cancelSignal = CancellationSignal()
          val prompt =
            BiometricPrompt.Builder(this@MainActivity)
              .setTitle(title.ifBlank { "Unlock LifeProof" })
              .setSubtitle(subtitle.ifBlank { "Confirm your identity to open the vault" })
              .setNegativeButton("Use PIN", mainExecutor) { _, _ ->
                notifyJsBiometricResult(false, "Cancelled")
              }
              .build()

          prompt.authenticate(
            cancelSignal,
            mainExecutor,
            object : BiometricPrompt.AuthenticationCallback() {
              override fun onAuthenticationSucceeded(
                result: BiometricPrompt.AuthenticationResult?
              ) {
                notifyJsBiometricResult(true, "Verified")
              }

              override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) {
                notifyJsBiometricResult(false, errString?.toString() ?: "Authentication error")
              }

              override fun onAuthenticationFailed() {
                // System prompt keeps listening until cancelled or succeeded
              }
            }
          )
        } catch (e: Exception) {
          Log.e(TAG, "Biometric prompt failed", e)
          notifyJsBiometricResult(false, "Biometrics unavailable")
        }
      }
    }

    @JavascriptInterface
    fun vibrate(durationMs: Long) {
      val clamped = durationMs.coerceIn(5L, 120L)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          val vm = getSystemService(VibratorManager::class.java)
          vm?.defaultVibrator?.vibrate(
            VibrationEffect.createOneShot(clamped, VibrationEffect.DEFAULT_AMPLITUDE)
          )
        } else {
          @Suppress("DEPRECATION")
          val vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            vibrator?.vibrate(
              VibrationEffect.createOneShot(clamped, VibrationEffect.DEFAULT_AMPLITUDE)
            )
          } else {
            @Suppress("DEPRECATION")
            vibrator?.vibrate(clamped)
          }
        }
      } catch (_: Exception) {
        // Best-effort haptics only
      }
    }

    @JavascriptInterface
    fun saveExportFile(filename: String, mimeType: String, base64Content: String) {
      try {
        val cleanBase64 = base64Content.substringAfter("base64,", base64Content)
        pendingExportBytes = Base64.decode(cleanBase64, Base64.DEFAULT)
        runOnUiThread {
          try {
            createDocumentLauncher.launch(filename)
          } catch (e: Exception) {
            pendingExportBytes = null
            Log.e(TAG, "Could not launch document creator", e)
            notifyJsSaveResult(false, "Unable to open save dialog")
          }
        }
      } catch (e: Exception) {
        Log.e(TAG, "Failed decoding export file", e)
        notifyJsSaveResult(false, "Export encoding error")
      }
    }

    @JavascriptInterface
    fun shareExportFile(filename: String, mimeType: String, base64Content: String) {
      try {
        val cleanBase64 = base64Content.substringAfter("base64,", base64Content)
        val bytes = Base64.decode(cleanBase64, Base64.DEFAULT)
        val exportDir = File(cacheDir, "exports").apply { mkdirs() }
        val safeName = filename.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val outFile = File(exportDir, safeName)
        outFile.writeBytes(bytes)
        val contentUri =
          FileProvider.getUriForFile(
            this@MainActivity,
            "${BuildConfig.APPLICATION_ID}.fileprovider",
            outFile
          )
        runOnUiThread {
          val shareIntent =
            Intent(Intent.ACTION_SEND).apply {
              type = mimeType.ifBlank { "application/octet-stream" }
              putExtra(Intent.EXTRA_STREAM, contentUri)
              addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
          startActivity(Intent.createChooser(shareIntent, "Share from LifeProof"))
        }
      } catch (e: Exception) {
        Log.e(TAG, "Share failed", e)
      }
    }

    @JavascriptInterface
    fun printCurrentPage() {
      runOnUiThread {
        val currentWebView = webView ?: return@runOnUiThread
        val printManager = getSystemService(Context.PRINT_SERVICE) as? PrintManager ?: return@runOnUiThread
        val adapter = currentWebView.createPrintDocumentAdapter("LifeProof_Emergency_Record")
        printManager.print(
          "LifeProof_Emergency_Record",
          adapter,
          PrintAttributes.Builder().build()
        )
      }
    }

    @JavascriptInterface
    fun dialPhone(phone: String) {
      val sanitized = phone.trim().filter { it.isDigit() || it == '+' || it == '*' || it == '#' }
      if (sanitized.isEmpty()) return
      runOnUiThread {
        try {
          startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$sanitized")))
        } catch (e: Exception) {
          Log.e(TAG, "Dial failed", e)
        }
      }
    }
  }

  companion object {
    private const val TAG = "LifeProofShell"
    private const val APP_HOST = "appassets.androidplatform.net"
  }
}
