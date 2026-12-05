package app.fintrack.android

import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.Button
import android.widget.LinearLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  private var localHome = "https://tauri.localhost/"
  private var localButton: Button? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    val button = Button(this).apply {
      text = getString(R.string.local_mode)
      isAllCaps = false
      visibility = View.GONE
      setOnClickListener { webView.loadUrl(localHome) }
    }
    localButton = button

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (isAccountPage(webView.url)) {
          webView.loadUrl(localHome)
          return
        }
        val history = webView.copyBackForwardList()
        if (history.currentIndex > 0 && isLocalPage(history.getItemAtIndex(history.currentIndex - 1)?.url)) {
          webView.goBack()
          return
        }
        isEnabled = false
        onBackPressedDispatcher.onBackPressed()
        isEnabled = true
      }
    })

    // Wry attaches the WebView immediately after this callback.
    webView.post {
      (webView.parent as? ViewGroup)?.removeView(webView)
      val container = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        addView(button, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        addView(webView, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
      }
      ViewCompat.setOnApplyWindowInsetsListener(container) { view, insets ->
        val safeArea = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
        view.setPadding(safeArea.left, safeArea.top, safeArea.right, maxOf(safeArea.bottom, keyboard.bottom))
        insets
      }
      setContentView(container)
      ViewCompat.requestApplyInsets(container)
      updateMode(webView)
    }
  }

  override fun onWebViewHistoryChanged(webView: WebView) {
    super.onWebViewHistoryChanged(webView)
    updateMode(webView)
  }

  private fun updateMode(webView: WebView) {
    val url = webView.url
    // In a developer build the bundled page is served by the Tauri dev server.
    if (BuildConfig.DEBUG && localHome == "https://tauri.localhost/" && url != null) {
      val location = Uri.parse(url)
      if (location.scheme == "http" && location.host != null && location.host != "tauri.localhost") {
        localHome = "${location.scheme}://${location.encodedAuthority}/"
      }
    }
    localButton?.visibility = if (isAccountPage(url)) View.VISIBLE else View.GONE
  }

  private fun isLocalPage(url: String?): Boolean {
    if (url == null) return false
    val location = Uri.parse(url)
    val local = Uri.parse(localHome)
    return location.scheme == local.scheme && location.encodedAuthority == local.encodedAuthority
  }

  private fun isAccountPage(url: String?): Boolean =
    url != null && url != "about:blank" && !isLocalPage(url)
}
