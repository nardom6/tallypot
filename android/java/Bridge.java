package io.github.nardom6.tallypot;

import android.webkit.JavascriptInterface;

/** What the page sees as window.TallypotAndroid. Calls arrive on a background thread. */
final class Bridge {
    private final MainActivity app;

    Bridge(MainActivity app) {
        this.app = app;
    }

    @JavascriptInterface
    public String version() {
        return app.versionName();
    }

    @JavascriptInterface
    public void saveFile(final String name, final String text) {
        app.runOnUiThread(() -> app.saveFile(name, text));
    }

    @JavascriptInterface
    public void shareText(final String title, final String text) {
        app.runOnUiThread(() -> app.shareText(title, text));
    }

    @JavascriptInterface
    public boolean copyText(String text) {
        return app.copyText(text);
    }

    @JavascriptInterface
    public void keepAwake(final boolean on) {
        app.runOnUiThread(() -> app.keepAwake(on));
    }

    @JavascriptInterface
    public void setTimer(final String id, final double endMillis, final String label) {
        app.runOnUiThread(() -> app.setTimer(id, endMillis, label));
    }

    @JavascriptInterface
    public void clearTimer(final String id) {
        app.runOnUiThread(() -> Timers.clear(app, id));
    }

    @JavascriptInterface
    public boolean canNotify() {
        return Timers.canNotify(app);
    }

    @JavascriptInterface
    public String takeShared() {
        return app.takeShared();
    }
}
