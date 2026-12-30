package app.dineflow.restaurant;

import android.annotation.SuppressLint;
import android.app.Dialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;

/**
 * DineFlow Standalone Capacitor Android Activity.
 * - Zero Chrome / Chrome Custom Tabs dependency.
 * - Native zoom lock (pinch, double-tap, text-zoom disabled).
 * - Preserves Capacitor bridge while handling UPI/tel/mailto/geo/WhatsApp natively.
 * - In-app popup WebView dialog for Firebase Google Sign-In & auth flows.
 * - Render-process crash recovery to avoid "DineFlow keeps stopping".
 * - App-native Back navigation wired to window.__dfHandleNativeBack().
 */
public class MainActivity extends BridgeActivity {

    private static final String APP_URL = "https://restaurant-rate-513495301489.asia-southeast1.run.app/";
    private static final String APP_HOST = "restaurant-rate-513495301489.asia-southeast1.run.app";
    private static final int REQ_NOTIFICATIONS = 1004;

    private static final int COLOR_OBSIDIAN = Color.parseColor("#0B0D10");
    private static final int COLOR_SURFACE = Color.parseColor("#14171C");
    private static final int COLOR_TEXT = Color.parseColor("#F5F5F5");

    private Dialog popupDialog;
    private WebView popupWebView;
    private long lastBackPressMs = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        if (window != null) {
            window.setStatusBarColor(COLOR_OBSIDIAN);
            window.setNavigationBarColor(COLOR_OBSIDIAN);
            window.getDecorView().setBackgroundColor(COLOR_OBSIDIAN);
        }

        Bridge bridge = getBridge();
        if (bridge != null && bridge.getWebView() != null) {
            WebView wv = bridge.getWebView();
            configureNativeWebView(wv);
            bridge.setWebViewClient(new DineFlowWebViewClient(bridge));
            wv.setWebChromeClient(new DineFlowWebChromeClient(bridge));
        }

        registerBackHandler();
        requestNotificationPermissionIfNeeded();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureNativeWebView(WebView wv) {
        wv.setBackgroundColor(COLOR_OBSIDIAN);
        wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
        wv.setVerticalScrollBarEnabled(false);
        wv.setHorizontalScrollBarEnabled(false);

        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setSupportMultipleWindows(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        // Global native zoom lock (no pinch, double-tap, or font-scale breaking layout)
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);

        // Clean User-Agent (remove "; wv" marker)
        String ua = s.getUserAgentString();
        if (ua != null) {
            s.setUserAgentString(ua.replace("; wv", ""));
        }

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(wv, true);
    }

    private boolean isDineFlowOrAuthHost(String host) {
        if (host == null || host.isEmpty()) return false;
        String h = host.toLowerCase();
        return h.equals(APP_HOST)
                || h.equals("localhost")
                || h.endsWith(".firebaseapp.com")
                || h.endsWith(".web.app")
                || h.equals("accounts.google.com")
                || h.endsWith(".google.com")
                || h.endsWith(".googleusercontent.com")
                || h.endsWith(".googleapis.com")
                || h.endsWith(".gstatic.com");
    }

    private boolean handleExternalOrSpecialUrl(Uri uri, boolean isPopup) {
        if (uri == null) return false;
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
        String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
        String fullUrl = uri.toString();

        // Allow internal Capacitor / asset / data / blob URLs
        if ("capacitor".equals(scheme) || "file".equals(scheme) || "data".equals(scheme)
                || "blob".equals(scheme) || "about".equals(scheme)) {
            return false;
        }

        // Native intents for UPI payments, phone, email, maps & WhatsApp (never Chrome)
        if ("upi".equals(scheme) || "tel".equals(scheme) || "mailto".equals(scheme)
                || "geo".equals(scheme) || "whatsapp".equals(scheme)
                || "wa.me".equals(host) || "maps.google.com".equals(host)
                || ("www.google.com".equals(host) && fullUrl.contains("/maps"))) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException e) {
                Toast.makeText(this, "No app installed to handle this action.", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        // Prevent downloading APK inside the already-installed standalone APK
        if (!isPopup && "https".equals(scheme) && host.equals(APP_HOST)
                && fullUrl.contains("/download/DineFlow.apk")) {
            Toast.makeText(this, "You are already using the standalone DineFlow app!", Toast.LENGTH_SHORT).show();
            return true;
        }

        // Keep DineFlow, Firebase & Google Sign-In strictly inside the app
        if ("https".equals(scheme) && isDineFlowOrAuthHost(host)) {
            return false;
        }

        // Keep other HTTPS links safely inside the app rather than opening Chrome
        if ("https".equals(scheme)) {
            return false;
        }

        // Block unexpected cleartext / unknown schemes
        return true;
    }

    private class DineFlowWebViewClient extends BridgeWebViewClient {
        DineFlowWebViewClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request != null ? request.getUrl() : null;
            if (handleExternalOrSpecialUrl(uri, false)) {
                return true;
            }
            return super.shouldOverrideUrlLoading(view, request);
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            if (url != null && handleExternalOrSpecialUrl(Uri.parse(url), false)) {
                return true;
            }
            return super.shouldOverrideUrlLoading(view, url);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // Gracefully recover instead of crashing the whole process
            runOnUiThread(() -> {
                Toast.makeText(MainActivity.this, "Reloading DineFlow…", Toast.LENGTH_SHORT).show();
                recreate();
            });
            return true;
        }
    }

    private class DineFlowWebChromeClient extends BridgeWebChromeClient {
        DineFlowWebChromeClient(Bridge bridge) {
            super(bridge);
        }

        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
            WebView child = new WebView(MainActivity.this);
            configureNativeWebView(child);

            child.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                    return handleExternalOrSpecialUrl(req != null ? req.getUrl() : null, true);
                }

                @Override
                @SuppressWarnings("deprecation")
                public boolean shouldOverrideUrlLoading(WebView v, String url) {
                    return url != null && handleExternalOrSpecialUrl(Uri.parse(url), true);
                }

                @Override
                public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                    closePopupDialog();
                    return true;
                }
            });

            child.setWebChromeClient(new WebChromeClient() {
                @Override
                public void onCloseWindow(WebView window) {
                    closePopupDialog();
                }
            });

            showPopupDialog(child);

            WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
            transport.setWebView(child);
            resultMsg.sendToTarget();
            return true;
        }

        @Override
        public void onCloseWindow(WebView window) {
            closePopupDialog();
        }
    }

    private void showPopupDialog(WebView child) {
        closePopupDialog();

        popupWebView = child;
        popupDialog = new Dialog(this, android.R.style.Theme_DeviceDefault_NoActionBar_Fullscreen);
        popupDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        container.setBackgroundColor(COLOR_OBSIDIAN);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setBackgroundColor(COLOR_SURFACE);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        int pad = dpToPx(12);
        bar.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("DineFlow Sign In");
        title.setTextColor(COLOR_TEXT);
        title.setTextSize(15);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        bar.addView(title, titleLp);

        TextView closeBtn = new TextView(this);
        closeBtn.setText("✕ Close");
        closeBtn.setTextColor(Color.parseColor("#FFB547"));
        closeBtn.setTextSize(14);
        closeBtn.setPadding(dpToPx(12), dpToPx(6), dpToPx(6), dpToPx(6));
        closeBtn.setOnClickListener(v -> closePopupDialog());
        bar.addView(closeBtn);

        container.addView(bar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        container.addView(child, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        popupDialog.setContentView(container);
        popupDialog.setOnDismissListener(d -> destroyPopupWebView());
        popupDialog.show();
    }

    private void closePopupDialog() {
        if (popupDialog != null) {
            try {
                if (popupDialog.isShowing()) {
                    popupDialog.dismiss();
                }
            } catch (Exception ignored) {
            }
            popupDialog = null;
        }
        destroyPopupWebView();
    }

    private void destroyPopupWebView() {
        if (popupWebView != null) {
            try {
                ViewGroup parent = (ViewGroup) popupWebView.getParent();
                if (parent != null) parent.removeView(popupWebView);
                popupWebView.destroy();
            } catch (Exception ignored) {
            }
            popupWebView = null;
        }
    }

    private void registerBackHandler() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                handleAppBack();
            }
        });
    }

    private void handleAppBack() {
        // 1. Close in-app OAuth / popup dialog first
        if (popupDialog != null && popupDialog.isShowing()) {
            if (popupWebView != null && popupWebView.canGoBack()) {
                popupWebView.goBack();
            } else {
                closePopupDialog();
            }
            return;
        }

        Bridge bridge = getBridge();
        WebView wv = bridge != null ? bridge.getWebView() : null;
        if (wv == null) {
            promptOrExit();
            return;
        }

        // 2. Ask DineFlow's in-app navigation / modal / drawer stack to handle Back
        wv.evaluateJavascript(
                "(function(){ return window.__dfHandleNativeBack ? window.__dfHandleNativeBack() : 'NO_HOOK'; })()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        String clean = value != null ? value.replace("\"", "").trim() : "NO_HOOK";
                        if ("HANDLED".equals(clean)) {
                            return;
                        }
                        if ("ROOT".equals(clean)) {
                            promptOrExit();
                            return;
                        }
                        if (wv.canGoBack()) {
                            wv.goBack();
                        } else {
                            promptOrExit();
                        }
                    }
                }
        );
    }

    private void promptOrExit() {
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs <= 2000L) {
            finish();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "Press back again to exit DineFlow", Toast.LENGTH_SHORT).show();
        }
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIFICATIONS);
            }
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        Uri data = intent != null ? intent.getData() : null;
        if (data != null && "https".equalsIgnoreCase(data.getScheme())
                && APP_HOST.equalsIgnoreCase(data.getHost())) {
            Bridge bridge = getBridge();
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().loadUrl(data.toString());
            }
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    public void onDestroy() {
        closePopupDialog();
        super.onDestroy();
    }

    private int dpToPx(int dp) {
        return Math.round(dp * getResources().getDisplayMetrics().density);
    }
}
