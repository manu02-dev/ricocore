package io.ricocore.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

/**
 * RICOCORE Android shell.
 *
 * The game lives in /web and is served to the WebView from a local virtual HTTPS origin
 * (appassets.androidplatform.net) so ES modules, fonts and localStorage behave exactly as
 * they do in a browser. No network permission is requested and external navigation is blocked.
 */
public class MainActivity extends Activity {

    private static final String TAG = "Ricocore";
    private static final String START_URL = "https://appassets.androidplatform.net/assets/index.html";

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private volatile float safeTopCss = 0f;
    private volatile float safeBottomCss = 0f;
    private boolean pageLoaded = false;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setBackgroundDrawableResource(R.color.bg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setNavigationBarContrastEnforced(false);
            getWindow().setStatusBarContrastEnforced(false);
        }
        hideSystemBars();

        assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(5, 7, 19));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setLongClickable(false);
        webView.setHapticFeedbackEnabled(false);
        webView.setOnLongClickListener(v -> true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            webView.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        }

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            s.setSafeBrowsingEnabled(false);
        }

        webView.addJavascriptInterface(new GameBridge(), "AndroidGame");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse local = assetLoader.shouldInterceptRequest(request.getUrl());
                if (local != null) return local;
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // The game is self-contained: never navigate away to the network.
                Uri uri = request.getUrl();
                return uri == null || !"appassets.androidplatform.net".equals(uri.getHost());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                hideSystemBars();
                refreshInsetsAndNotify();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.d(TAG, message.message() + " @" + message.lineNumber());
                return true;
            }
        });

        setContentView(webView);
        webView.post(this::refreshInsetsAndNotify);
        webView.loadUrl(START_URL);
    }

    /** JS bridge: haptics and safe-area information only. Nothing here can read user data. */
    private final class GameBridge {
        @JavascriptInterface
        public void vibrate(int ms) {
            if (ms <= 0) return;
            final int clamped = Math.min(ms, 250);
            runOnUiThread(() -> {
                try {
                    Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                    if (v == null || !v.hasVibrator()) return;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        v.vibrate(VibrationEffect.createOneShot(clamped, VibrationEffect.DEFAULT_AMPLITUDE));
                    } else {
                        v.vibrate(clamped);
                    }
                } catch (Exception e) {
                    Log.d(TAG, "Haptic skipped: " + e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public float getSafeTop() {
            return safeTopCss;
        }

        @JavascriptInterface
        public float getSafeBottom() {
            return safeBottomCss;
        }
    }

    private void readInsets(WindowInsets insets) {
        if (insets == null) return;
        float density = getResources().getDisplayMetrics().density;
        if (density <= 0f) density = 1f;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Insets cut = insets.getInsets(WindowInsets.Type.displayCutout());
            Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
            // HUD is hidden in immersive mode; only the physical cutout matters at the top.
            float topPx = Math.max(cut.top, 0);
            float bottomPx = Math.max(cut.bottom, 0);
            safeTopCss = topPx / density;
            safeBottomCss = bottomPx / density;
            // If bars happen to be visible (e.g. transient swipe), keep content clear of the nav bar.
            if (bars.bottom > 0 && !isFinishing()) {
                // Not added to top/bottom permanently; immersive mode hides them again.
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            android.view.DisplayCutout dc = insets.getDisplayCutout();
            if (dc != null) {
                safeTopCss = dc.getSafeInsetTop() / density;
                safeBottomCss = dc.getSafeInsetBottom() / density;
            } else {
                safeTopCss = 0f;
                safeBottomCss = 0f;
            }
        }
    }

    private void refreshInsetsAndNotify() {
        if (webView == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            webView.setOnApplyWindowInsetsListener((v, insets) -> {
                readInsets(insets);
                return v.onApplyWindowInsets(insets);
            });
            webView.requestApplyInsets();
            View root = getWindow().getDecorView();
            WindowInsets wi = root.getRootWindowInsets();
            if (wi != null) readInsets(wi);
        }
        if (pageLoaded) {
            // Let the page pick up cutout padding once it is known.
            webView.postDelayed(() -> {
                if (webView != null) webView.evaluateJavascript(
                        "(function(){try{window.dispatchEvent(new Event('resize'));}catch(e){}})()", null);
            }, 180);
        }
    }

    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemBars();
            refreshInsetsAndNotify();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.evaluateJavascript(
                    "(function(){try{if(window.RicocoreOnPause)window.RicocoreOnPause();}catch(e){}})()", null);
            webView.onPause();
            webView.pauseTimers();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemBars();
        if (webView != null) {
            webView.resumeTimers();
            webView.onResume();
            webView.evaluateJavascript(
                    "(function(){try{if(window.RicocoreOnResume)window.RicocoreOnResume();}catch(e){}})()", null);
            refreshInsetsAndNotify();
        }
    }

    @Override
    public void onBackPressed() {
        if (webView == null || !pageLoaded) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(function(){try{return (window.handleAndroidBack && window.handleAndroidBack()) || 'exit';}catch(e){return 'exit';}})()",
                value -> {
                    if (value == null || value.contains("exit")) {
                        finish();
                    }
                });
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidGame");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
