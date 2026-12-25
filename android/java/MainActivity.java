package io.github.nardom6.tallypot;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The whole app: one screen holding the packed web pages, plus the few things a page can't do itself. */
public final class MainActivity extends Activity {
    private static final int PICK_FILE = 1;
    private static final int SAVE_FILE = 2;
    private static final int ASK_NOTIFY = 3;
    private static final int OLDEST_CHROME = 103;
    private static final int MAX_SHARED = 100_000;
    private static final String STATE_URL = "url";
    private static final String STATE_SHARED = "shared";

    private FrameLayout root;
    private FrameLayout content;
    private View statusStrip;
    private WebView web;
    private String lastUrl = WebFiles.START;
    private boolean pageReady;
    private final List<String> waitingEvents = new ArrayList<>();
    private ValueCallback<Uri[]> pickCallback;
    private boolean askedToNotify;
    private long lastTouch = -10_000;
    private long lastCrash = -60_000;
    private final Object sharedLock = new Object();
    private String shared = "";

    // ---- starting, stopping ----

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) {
            String url = state.getString(STATE_URL);
            if (url != null && WebFiles.isOurs(Uri.parse(url))) lastUrl = url;
            shared = state.getString(STATE_SHARED, "");
        } else {
            readShared(getIntent());
        }
        Timers.channels(this);
        buildFrame();
        showWeb();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (readShared(intent)) tell("shared", "true");
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString(STATE_URL, lastUrl);
        synchronized (sharedLock) {
            out.putString(STATE_SHARED, shared);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        answerPick(null);
        dropWeb();
        super.onDestroy();
    }

    @Override
    public void onUserInteraction() {
        super.onUserInteraction();
        lastTouch = SystemClock.uptimeMillis();
    }

    /** Used by the back button and the back gesture on every version: the manifest keeps the classic call. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    // ---- the frame round the page: system bars, cutouts, keyboard, light and dark ----

    private void buildFrame() {
        root = new FrameLayout(this);
        content = new FrameLayout(this);
        statusStrip = new View(this);
        statusStrip.setBackgroundColor(getColor(R.color.brand));
        root.addView(content, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(statusStrip, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, Gravity.TOP));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            // Android 15 draws apps behind the system bars whatever they ask for, so do it the same way from 11 up.
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets in = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                FrameLayout.LayoutParams page = (FrameLayout.LayoutParams) content.getLayoutParams();
                page.setMargins(in.left, in.top, in.right, in.bottom);
                content.setLayoutParams(page);
                ViewGroup.LayoutParams strip = statusStrip.getLayoutParams();
                strip.height = in.top;
                statusStrip.setLayoutParams(strip);
                return WindowInsets.CONSUMED;
            });
        }
        paint();
    }

    @SuppressWarnings("deprecation")
    private void paint() {
        boolean night = isNight();
        Window window = getWindow();
        root.setBackgroundColor(getColor(R.color.surface));
        content.setBackgroundColor(getColor(R.color.page));
        if (web != null) web.setBackgroundColor(getColor(R.color.page));
        window.setStatusBarColor(getColor(R.color.brand));
        window.setNavigationBarColor(getColor(R.color.surface));
        if (Build.VERSION.SDK_INT >= 29) window.setNavigationBarContrastEnforced(false);
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController bars = window.getInsetsController();
            if (bars != null) {
                int both = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                bars.setSystemBarsAppearance(
                        night ? 0 : WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS, both);
            }
        } else {
            window.getDecorView().setSystemUiVisibility(night ? 0 : View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
    }

    private boolean isNight() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
    }

    @Override
    public void onConfigurationChanged(Configuration now) {
        super.onConfigurationChanged(now);
        // The WebView reads light or dark from this theme, which isn't reloaded for us as we aren't restarted.
        getTheme().applyStyle(R.style.AppTheme, true);
        paint();
        if (web != null) nudgeColours(web.getSettings());
    }

    /** Any real settings change makes the WebView look at the theme again; this one has no visible effect. */
    private void nudgeColours(WebSettings settings) {
        settings.setDefaultFixedFontSize(isNight() ? 14 : 13);
    }

    // ---- the page ----

    private void showWeb() {
        dropWeb();
        content.removeAllViews();
        int chrome;
        try {
            if (WebView.getCurrentWebViewPackage() == null) {
                showOld();
                return;
            }
            web = new WebView(this);
            chrome = chromeVersion(web.getSettings().getUserAgentString());
        } catch (RuntimeException missing) {
            // No WebView, or it is being updated right now.
            web = null;
            showOld();
            return;
        }
        if (chrome > 0 && chrome < OLDEST_CHROME) {
            dropWeb();
            showOld();
            return;
        }
        setUp(web);
        content.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.requestFocus();
        web.loadUrl(lastUrl);
    }

    private static int chromeVersion(String agent) {
        Matcher found = Pattern.compile("Chrome/(\\d{1,6})").matcher(agent == null ? "" : agent);
        return found.find() ? Integer.parseInt(found.group(1)) : 0;
    }

    @SuppressWarnings({"deprecation", "SetJavaScriptEnabled"})
    private void setUp(WebView view) {
        WebView.setWebContentsDebuggingEnabled(false);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setGeolocationEnabled(false);
        settings.setSafeBrowsingEnabled(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        nudgeColours(settings);
        view.setBackgroundColor(getColor(R.color.page));
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        view.setWebViewClient(new Pages());
        view.setWebChromeClient(new Chrome());
        view.addJavascriptInterface(new Bridge(this), "TallypotAndroid");
        // The files are already on the phone, so a service worker could only serve stale copies after an update.
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                return WebFiles.refuse(404, "Not Found");
            }
        });
    }

    private void dropWeb() {
        pageReady = false;
        if (web == null) return;
        WebView old = web;
        web = null;
        keepAwake(false);
        ViewGroup parent = (ViewGroup) old.getParent();
        if (parent != null) parent.removeView(old);
        old.destroy();
    }

    private final class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return WebFiles.answer(getAssets(), request);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (WebFiles.isOurs(uri)) {
                String path = uri.getPath();
                return !(path == null || path.isEmpty() || path.equals("/") || path.equals("/index.html"));
            }
            String scheme = uri.getScheme();
            boolean link = "https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme);
            boolean tapped = request.hasGesture() || SystemClock.uptimeMillis() - lastTouch < 3000;
            if (link && request.isForMainFrame() && tapped) openOutside(uri);
            return true;
        }

        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
            if (view == web && url != null && WebFiles.isOurs(Uri.parse(url))) lastUrl = url;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (view != web) return;
            pageReady = true;
            for (String script : waitingEvents) view.evaluateJavascript(script, null);
            waitingEvents.clear();
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view != web) return true;
            answerPick(null);
            long now = SystemClock.uptimeMillis();
            boolean again = detail.didCrash() && now - lastCrash < 30_000;
            lastCrash = now;
            if (again) {
                dropWeb();
                lastUrl = WebFiles.START;
                showMessage(R.string.crash_title, R.string.crash_text, false);
            } else {
                showWeb();
            }
            return true;
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            answerPick(null);
            pickCallback = callback;
            // Any type: many file apps report a .json backup as plain "file" and would grey it out.
            String type = "*/*";
            String[] accept = params.getAcceptTypes();
            if (accept != null && accept.length == 1 && "image/*".equals(accept[0])) type = "image/*";
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type);
            try {
                startActivityForResult(pick, PICK_FILE);
            } catch (ActivityNotFoundException none) {
                answerPick(null);
                say(R.string.no_app);
            }
            return true;
        }
    }

    private void answerPick(Uri[] picked) {
        ValueCallback<Uri[]> callback = pickCallback;
        pickCallback = null;
        if (callback != null) callback.onReceiveValue(picked);
    }

    private void openOutside(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException | SecurityException none) {
            say(R.string.no_app);
        }
    }

    /** Sends a tallypot-native event. Both values are fixed words from this file, never outside text. */
    private void tell(String type, String ok) {
        String script = "window.dispatchEvent(new CustomEvent('tallypot-native',{detail:{type:'"
                + type + "',ok:" + ok + "}}))";
        if (web != null && pageReady) web.evaluateJavascript(script, null);
        else waitingEvents.add(script);
    }

    // ---- plain screens for when the page can't be shown ----

    private void showOld() {
        showMessage(R.string.old_title, R.string.old_text, true);
    }

    private void showMessage(int title, int text, boolean store) {
        content.removeAllViews();
        int gap = Math.round(24 * getResources().getDisplayMetrics().density);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER_VERTICAL);
        box.setPadding(gap, gap, gap, gap);
        box.addView(words(title, 24));
        TextView body = words(text, 17);
        body.setPadding(0, gap / 2, 0, gap);
        box.addView(body);
        if (store) box.addView(button(R.string.old_store, view -> openStore()));
        box.addView(button(R.string.retry, view -> showWeb()));
        content.addView(box, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private TextView words(int text, int size) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(getColor(R.color.ink));
        return view;
    }

    private Button button(int text, View.OnClickListener action) {
        Button view = new Button(this);
        view.setText(text);
        view.setAllCaps(false);
        view.setOnClickListener(action);
        return view;
    }

    private void openStore() {
        PackageInfo current = WebView.getCurrentWebViewPackage();
        String name = current == null ? "com.google.android.webview" : current.packageName;
        openOutside(Uri.parse("https://play.google.com/store/apps/details?id=" + Uri.encode(name)));
    }

    private void say(int text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    // ---- what the bridge asks for ----

    String versionName() {
        try {
            String name = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            return name == null ? "" : name;
        } catch (PackageManager.NameNotFoundException impossible) {
            return "";
        }
    }

    void keepAwake(boolean on) {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    boolean copyText(String text) {
        if (text == null) return false;
        try {
            getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Tallypot", text));
            return true;
        } catch (RuntimeException refused) {
            return false;
        }
    }

    void shareText(String title, String text) {
        if (text == null) return;
        Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
        if (title != null) send.putExtra(Intent.EXTRA_SUBJECT, title);
        try {
            startActivity(Intent.createChooser(send, title));
        } catch (RuntimeException tooLongOrNone) {
            say(R.string.no_app);
        }
    }

    void setTimer(String id, double endMillis, String label) {
        if (Double.isNaN(endMillis) || Double.isInfinite(endMillis)) return;
        // The alarm is set whatever the answer, so allowing notifications later still lets it ring.
        Timers.set(this, id, (long) endMillis, label);
        if (Build.VERSION.SDK_INT >= 33 && !askedToNotify && checkSelfPermission(
                Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            askedToNotify = true;
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFY);
        }
    }

    // ---- saving a backup ----

    /** Kept on disk while the picker is open, in case the phone closes the app behind it. */
    private File pendingSave() {
        return new File(getCacheDir(), "pending-save.json");
    }

    void saveFile(String name, String text) {
        if (text == null) return;
        String clean = name == null ? "" : name.replaceAll("[^A-Za-z0-9._ -]", "").trim();
        if (clean.isEmpty()) clean = "tallypot.json";
        try (OutputStream out = new FileOutputStream(pendingSave())) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        } catch (IOException full) {
            tell("saved", "false");
            return;
        }
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/json").putExtra(Intent.EXTRA_TITLE, clean);
        try {
            startActivityForResult(create, SAVE_FILE);
        } catch (ActivityNotFoundException none) {
            tell("saved", "false");
        }
    }

    private void writeSave(final Uri to) {
        new Thread(() -> {
            boolean done = false;
            try (InputStream in = new FileInputStream(pendingSave()); OutputStream out = openForWriting(to)) {
                byte[] block = new byte[16_384];
                int n;
                while ((n = in.read(block)) > 0) out.write(block, 0, n);
                out.flush();
                done = true;
            } catch (IOException | RuntimeException failed) {
                // Reported below. A failure while closing also lands here, after done was set.
                done = false;
            }
            final String ok = done ? "true" : "false";
            pendingSave().delete();
            runOnUiThread(() -> tell("saved", ok));
        }, "save-backup").start();
    }

    private OutputStream openForWriting(Uri to) throws IOException {
        OutputStream out;
        try {
            out = getContentResolver().openOutputStream(to, "wt");
        } catch (FileNotFoundException | RuntimeException noTruncate) {
            // Some storage apps only know plain "w".
            out = getContentResolver().openOutputStream(to, "w");
        }
        if (out == null) throw new IOException("no stream");
        return out;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        // Only another app's content, never a path into our own files.
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (request == PICK_FILE) {
            answerPick(uri == null ? null : new Uri[]{uri});
        } else if (request == SAVE_FILE) {
            if (uri != null) {
                writeSave(uri);
            } else {
                pendingSave().delete();
                tell("saved", result == RESULT_OK ? "false" : "null");
            }
        }
    }

    // ---- text shared from other apps ----

    /** True when the intent brought new text. */
    private boolean readShared(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())
                || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        CharSequence text;
        try {
            text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        } catch (RuntimeException unreadable) {
            return false;
        }
        if (text == null) return false;
        String clean = text.toString().trim();
        if (clean.isEmpty()) return false;
        if (clean.length() > MAX_SHARED) clean = clean.substring(0, MAX_SHARED);
        synchronized (sharedLock) {
            shared = clean;
        }
        return true;
    }

    String takeShared() {
        synchronized (sharedLock) {
            String text = shared;
            shared = "";
            return text;
        }
    }
}
