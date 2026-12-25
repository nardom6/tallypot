package io.github.nardom6.tallypot;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** Answers every request the page makes from the files packed in the app. Nothing reaches a network. */
final class WebFiles {
    static final String HOST = "appassets.androidplatform.net";
    static final String START = "https://" + HOST + "/index.html";

    private WebFiles() {
    }

    static boolean isOurs(Uri uri) {
        return uri != null && "https".equalsIgnoreCase(uri.getScheme())
                && HOST.equalsIgnoreCase(uri.getHost()) && uri.getPort() == -1;
    }

    /** Null only for data:, blob: and similar, which the WebView handles itself. */
    static WebResourceResponse answer(AssetManager assets, WebResourceRequest request) {
        Uri uri = request.getUrl();
        String scheme = uri.getScheme();
        if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) return null;
        if (!isOurs(uri)) return refuse(403, "Forbidden");
        String path = uri.getPath();
        if (path == null || path.isEmpty() || path.equals("/")) path = "/index.html";
        if (!"GET".equalsIgnoreCase(request.getMethod()) || path.contains("..") || path.contains("//")) {
            return refuse(404, "Not Found");
        }
        String mime = mime(path);
        if (mime == null) return refuse(404, "Not Found");
        try {
            InputStream file = assets.open("www" + path);
            boolean text = !mime.startsWith("font/") && !mime.equals("image/png");
            return new WebResourceResponse(mime, text ? "utf-8" : null, 200, "OK", headers(), file);
        } catch (IOException missing) {
            return refuse(404, "Not Found");
        }
    }

    static WebResourceResponse refuse(int status, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", status, reason, headers(),
                new ByteArrayInputStream(new byte[0]));
    }

    private static Map<String, String> headers() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        return headers;
    }

    private static String mime(String path) {
        switch (path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
            case "html": return "text/html";
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "webmanifest": return "application/manifest+json";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "woff2": return "font/woff2";
            default: return null;
        }
    }
}
