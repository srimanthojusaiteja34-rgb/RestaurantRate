package app.dineflow.restaurant;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

/**
 * DineFlow Standalone Native Android Activity.
 * - Zero Chrome / Chrome Custom Tabs dependency.
 * - Full-screen Obsidian Dark native shell + animated splash overlay.
 * - Native zoom lock (pinch, double-tap, text-zoom disabled).
 * - In-app popup WebView dialog for Firebase Google Sign-In & auth flows.
 * - Native file/photo picker, camera QR permission, geolocation, and offline fallback.
 * - App-native Back navigation wired directly to DineFlow's in-app modal/view stack.
 */
public class MainActivity extends Activity {

    private static final String APP_URL = "https://restaurant-rate-513495301489.asia-southeast1.run.app/";
    private static final String APP_HOST = "restaurant-rate-513495301489.asia-southeast1.run.app";
    private static final String OFFLINE_URL = "file:///android_asset/offline.html";

    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_CAMERA = 1002;
    private static final int REQ_LOCATION = 1003;
    private static final int REQ_NOTIFICATIONS = 1004;

    private static final int COLOR_OBSIDIAN = Color.parseColor("#0B0D10");
    private static final int COLOR_SURFACE = Color.parseColor("#14171C");
    private static final int COLOR_ACCENT = Color.parseColor("#FFB547");
    private static final int COLOR_TEXT = Color.parseColor("#F5F5F5");

    private FrameLayout rootLayout;
    private WebView webView;
    private FrameLayout splashOverlay;
    private Dialog popupDialog;
    private WebView popupWebView;

    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingWebPermission;
    private String pendingGeoOrigin;
    private GeolocationPermissions.Callback pendingGeoCallback;

    private boolean splashDismissed = false;
    private boolean showingOffline = false;
    private long lastBackPressMs = 0L;
    private OnBackInvokedCallback backInvokedCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        if (window != null) {
            window.setStatusBarColor(COLOR_OBSIDIAN);
            window.setNavigationBarColor(COLOR_OBSIDIAN);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                window.setDecorFitsSystemWindows(false);
            }
        }

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(COLOR_OBSIDIAN);
        applySystemBarInsets(rootLayout);

        webView = createConfiguredWebView(false);
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        splashOverlay = buildSplashOverlay();
        rootLayout.addView(splashOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        setContentView(rootLayout);

        registerPredictiveBack();
        requestNotificationPermissionIfNeeded();

        String initialUrl = resolveStartUrl(getIntent());
        if (isOnline()) {
            webView.loadUrl(initialUrl);
        } else {
            showOfflinePage();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String deepUrl = resolveStartUrl(intent);
        if (webView != null && deepUrl != null && !deepUrl.isEmpty()) {
            if (isOnline()) {
                showingOffline = false;
                webView.loadUrl(deepUrl);
            } else {
                showOfflinePage();
            }
        }
    }

    private String resolveStartUrl(Intent intent) {
        if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction())) {
            Uri data = intent.getData();
            if (data != null && "https".equalsIgnoreCase(data.getScheme()) && isDineFlowHost(data.getHost())) {
                return data.toString();
            }
        }
        return APP_URL;
    }

    private void applySystemBarInsets(final View target) {
        target.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                    v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                    return WindowInsets.CONSUMED;
                } else {
                    v.setPadding(
                            insets.getSystemWindowInsetLeft(),
                            insets.getSystemWindowInsetTop(),
                            insets.getSystemWindowInsetRight(),
                            insets.getSystemWindowInsetBottom()
                    );
                    return insets.consumeSystemWindowInsets();
                }
            }
        });
    }

    private FrameLayout buildSplashOverlay() {
        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(COLOR_OBSIDIAN);
        overlay.setClickable(true);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.splash_logo);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        int logoSize = dpToPx(132);
        LinearLayout.LayoutParams logoLp = new LinearLayout.LayoutParams(logoSize, logoSize);
        col.addView(logo, logoLp);

        TextView title = new TextView(this);
        title.setText(R.string.app_name);
        title.setTextColor(COLOR_TEXT);
        title.setTextSize(26f);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        titleLp.topMargin = dpToPx(14);
        col.addView(title, titleLp);

        TextView tag = new TextView(this);
        tag.setText(R.string.app_tagline);
        tag.setTextColor(COLOR_ACCENT);
        tag.setTextSize(13f);
        LinearLayout.LayoutParams tagLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tagLp.topMargin = dpToPx(6);
        col.addView(tag, tagLp);

        ProgressBar spinner = new ProgressBar(this);
        spinner.setIndeterminate(true);
        LinearLayout.LayoutParams spinLp = new LinearLayout.LayoutParams(dpToPx(28), dpToPx(28));
        spinLp.topMargin = dpToPx(26);
        col.addView(spinner, spinLp);

        FrameLayout.LayoutParams colLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
        );
        overlay.addView(col, colLp);
        return overlay;
    }

    private void dismissSplash() {
        if (splashDismissed || splashOverlay == null) return;
        splashDismissed = true;
        splashOverlay.animate()
                .alpha(0f)
                .setDuration(240L)
                .withEndAction(new Runnable() {
                    @Override
                    public void run() {
                        if (splashOverlay != null) {
                            splashOverlay.setVisibility(View.GONE);
                        }
                    }
                })
                .start();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView createConfiguredWebView(final boolean isPopup) {
        final WebView wv = new WebView(this);
        wv.setBackgroundColor(COLOR_OBSIDIAN);
        wv.setOverScrollMode(View.OVER_SCROLL_NEVER);
        wv.setHorizontalScrollBarEnabled(false);
        wv.setVerticalScrollBarEnabled(false);
        wv.setLayerType(View.LAYER_TYPE_HARDWARE, null);

        WebSettings settings = wv.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(!isPopup);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);

        // Native zoom lock (fixed 1.0 scale, zero pinch/double-tap/text-zoom distortion)
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);

        // Clean standalone User-Agent so auth flows recognize standard mobile WebView cleanly
        String defaultUa = settings.getUserAgentString();
        if (defaultUa != null) {
            String cleanUa = defaultUa.replace("; wv", "").replaceAll("Version/\\d+\\.\\d+\\s*", "");
            settings.setUserAgentString(cleanUa);
        }

        // Persist cookies across app restarts (stay signed in like Instagram/WhatsApp)
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(wv, true);

        // Disable browser long-press save-image/copy-link menus on non-text elements
        wv.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                WebView.HitTestResult hit = wv.getHitTestResult();
                if (hit == null) return true;
                int type = hit.getType();
                return type != WebView.HitTestResult.EDIT_TEXT_TYPE;
            }
        });

        wv.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                return handleUrlNavigation(view, uri, isPopup);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (!isPopup) {
                    dismissSplash();
                    if (url != null && url.startsWith("https://")) {
                        showingOffline = false;
                    }
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (!isPopup && request != null && request.isForMainFrame()) {
                    String failingUrl = request.getUrl() != null ? request.getUrl().toString() : "";
                    if (!failingUrl.startsWith("file:///android_asset/")) {
                        showOfflinePage();
                    }
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // Recover gracefully instead of crashing with "DineFlow keeps stopping"
                if (isPopup) {
                    closePopupDialog();
                    return true;
                }
                if (webView != null) {
                    rootLayout.removeView(webView);
                    webView.destroy();
                }
                webView = createConfiguredWebView(false);
                rootLayout.addView(webView, 0, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                ));
                if (isOnline()) {
                    webView.loadUrl(APP_URL);
                } else {
                    showOfflinePage();
                }
                return true;
            }
        });

        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                openInAppPopupWindow(resultMsg);
                return true;
            }

            @Override
            public void onCloseWindow(WebView window) {
                if (isPopup) {
                    closePopupDialog();
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                    filePathCallback = null;
                }
                filePathCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    }
                    startActivityForResult(Intent.createChooser(intent, "Select Photo"), REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "Could not open file picker.", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        String[] resources = request.getResources();
                        boolean wantsCamera = false;
                        for (String r : resources) {
                            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) {
                                wantsCamera = true;
                                break;
                            }
                        }
                        if (wantsCamera) {
                            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                                request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                            } else {
                                pendingWebPermission = request;
                                requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
                            }
                        } else {
                            request.deny();
                        }
                    }
                });
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(final String origin, final GeolocationPermissions.Callback callback) {
                boolean hasFine = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                boolean hasCoarse = checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                if (hasFine || hasCoarse) {
                    callback.invoke(origin, true, false);
                } else {
                    pendingGeoOrigin = origin;
                    pendingGeoCallback = callback;
                    requestPermissions(new String[]{
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                    }, REQ_LOCATION);
                }
            }
        });

        return wv;
    }

    private void openInAppPopupWindow(Message resultMsg) {
        closePopupDialog();
        popupWebView = createConfiguredWebView(true);

        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        container.setBackgroundColor(COLOR_OBSIDIAN);

        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setBackgroundColor(COLOR_SURFACE);
        int padH = dpToPx(14);
        int padV = dpToPx(10);
        topBar.setPadding(padH, padV, padH, padV);

        TextView title = new TextView(this);
        title.setText("DineFlow Sign-In");
        title.setTextColor(COLOR_TEXT);
        title.setTextSize(15f);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
        topBar.addView(title, titleLp);

        TextView closeBtn = new TextView(this);
        closeBtn.setText("Close");
        closeBtn.setTextColor(COLOR_ACCENT);
        closeBtn.setTextSize(14f);
        closeBtn.setPadding(dpToPx(10), dpToPx(6), dpToPx(6), dpToPx(6));
        closeBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                closePopupDialog();
            }
        });
        topBar.addView(closeBtn);

        container.addView(topBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        container.addView(popupWebView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        popupDialog = new Dialog(this, android.R.style.Theme_Material_NoActionBar);
        popupDialog.setContentView(container);
        Window dw = popupDialog.getWindow();
        if (dw != null) {
            dw.setStatusBarColor(COLOR_SURFACE);
            dw.setNavigationBarColor(COLOR_OBSIDIAN);
        }
        popupDialog.setOnCancelListener(new android.content.DialogInterface.OnCancelListener() {
            @Override
            public void onCancel(android.content.DialogInterface dialog) {
                closePopupDialog();
            }
        });
        popupDialog.show();

        WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
        transport.setWebView(popupWebView);
        resultMsg.sendToTarget();
    }

    private void closePopupDialog() {
        if (popupDialog != null) {
            try {
                popupDialog.dismiss();
            } catch (Exception ignored) {
            }
            popupDialog = null;
        }
        if (popupWebView != null) {
            try {
                popupWebView.destroy();
            } catch (Exception ignored) {
            }
            popupWebView = null;
        }
    }

    private boolean isDineFlowHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase();
        return h.equals(APP_HOST)
                || h.endsWith(".cloud.run")
                || h.equals("majestic-text-p4flp.firebaseapp.com")
                || h.equals("accounts.google.com")
                || h.endsWith(".google.com") && h.startsWith("accounts.")
                || h.endsWith(".googleapis.com")
                || h.endsWith(".gstatic.com");
    }

    private boolean handleUrlNavigation(WebView view, Uri uri, boolean isPopup) {
        if (uri == null) return false;
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
        String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
        String fullUrl = uri.toString();

        // Reload offline fallback cleanly back into DineFlow
        if ("file".equals(scheme) && fullUrl.startsWith("file:///android_asset/")) {
            return false;
        }
        if ("file".equals(scheme) && !fullUrl.startsWith("file:///android_asset/")) {
            if (isOnline()) {
                showingOffline = false;
                view.loadUrl(APP_URL);
            }
            return true;
        }

        // Native payment, phone, email, maps & WhatsApp intents (never Chrome)
        if ("upi".equals(scheme) || "tel".equals(scheme) || "mailto".equals(scheme)
                || "geo".equals(scheme) || "whatsapp".equals(scheme)
                || "wa.me".equals(host) || "maps.google.com".equals(host)
                || ("www.google.com".equals(host) && fullUrl.contains("/maps"))) {
            try {
                Intent external = new Intent(Intent.ACTION_VIEW, uri);
                startActivity(external);
            } catch (ActivityNotFoundException e) {
                Toast.makeText(this, "No app installed to handle this action.", Toast.LENGTH_SHORT).show();
            }
            return true;
        }

        // Keep ALL DineFlow app routes, Firebase Auth & Google Sign-In INSIDE DineFlow
        if ("https".equals(scheme) && isDineFlowHost(host)) {
            if (!isPopup && fullUrl.contains("/download/DineFlow.apk")) {
                Toast.makeText(this, "You are already using the standalone DineFlow app!", Toast.LENGTH_SHORT).show();
                return true;
            }
            return false;
        }

        // Block unexpected cleartext or external browser hops — keep safe inside app popup
        if ("https".equals(scheme)) {
            return false;
        }
        return true;
    }

    private void showOfflinePage() {
        showingOffline = true;
        if (webView != null) {
            webView.loadUrl(OFFLINE_URL);
        }
        dismissSplash();
    }

    private boolean isOnline() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Network nw = cm.getActiveNetwork();
            if (nw == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(nw);
            return caps != null && (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                    || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
        } else {
            return true;
        }
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33) {
            if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIFICATIONS);
            }
        }
    }

    private void registerPredictiveBack() {
        if (Build.VERSION.SDK_INT >= 33) {
            backInvokedCallback = new OnBackInvokedCallback() {
                @Override
                public void onBackInvoked() {
                    handleAppBack();
                }
            };
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    backInvokedCallback
            );
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleAppBack();
    }

    private void handleAppBack() {
        // 1. Close in-app OAuth / popup window first
        if (popupDialog != null && popupDialog.isShowing()) {
            if (popupWebView != null && popupWebView.canGoBack()) {
                popupWebView.goBack();
            } else {
                closePopupDialog();
            }
            return;
        }

        // 2. If offline screen is showing, allow double-back exit
        if (showingOffline || webView == null) {
            promptOrExit();
            return;
        }

        // 3. Ask DineFlow's own in-app navigation & modal/drawer stack to handle Back
        webView.evaluateJavascript(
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
                        if (webView != null && webView.canGoBack()) {
                            webView.goBack();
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

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER && filePathCallback != null) {
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                ClipData clipData = data.getClipData();
                if (clipData != null && clipData.getItemCount() > 0) {
                    results = new Uri[clipData.getItemCount()];
                    for (int i = 0; i < clipData.getItemCount(); i++) {
                        results[i] = clipData.getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA && pendingWebPermission != null) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted) {
                pendingWebPermission.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } else {
                pendingWebPermission.deny();
            }
            pendingWebPermission = null;
        } else if (requestCode == REQ_LOCATION && pendingGeoCallback != null) {
            boolean granted = false;
            for (int r : grantResults) {
                if (r == PackageManager.PERMISSION_GRANTED) {
                    granted = true;
                    break;
                }
            }
            pendingGeoCallback.invoke(pendingGeoOrigin, granted, false);
            pendingGeoCallback = null;
            pendingGeoOrigin = null;
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onDestroy() {
        closePopupDialog();
        if (Build.VERSION.SDK_INT >= 33 && backInvokedCallback != null) {
            try {
                getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backInvokedCallback);
            } catch (Exception ignored) {
            }
        }
        if (webView != null) {
            try {
                rootLayout.removeView(webView);
                webView.destroy();
            } catch (Exception ignored) {
            }
            webView = null;
        }
        super.onDestroy();
    }

    private int dpToPx(int dp) {
        float density = getResources().getDisplayMetrics().density;
        return Math.round(dp * density);
    }
}
