package com.bpotycoon.sitedirector;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.IOException;
import java.util.Map;

/** Hosts the game, which lives in assets/www, in a full-screen WebView with no network access. */
public class MainActivity extends Activity {
    /** Reserved name that never resolves; every request to it is answered from the APK. */
    private static final String HOST = "game.invalid";
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html", "js", "text/javascript", "css", "text/css",
            "woff2", "font/woff2", "webp", "image/webp", "txt", "text/plain");
    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(6, 59, 69));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return serve(r.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !HOST.equals(r.getUrl().getHost());
            }
        });
        /* Android 15 draws apps edge to edge, so keep the game clear of the bars and the keyboard. */
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            web.setOnApplyWindowInsetsListener((v, in) -> {
                Insets i = in.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                ((android.view.ViewGroup.MarginLayoutParams) v.getLayoutParams())
                        .setMargins(i.left, i.top, i.right, i.bottom);
                v.requestLayout();
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private WebResourceResponse serve(Uri u) {
        String path = u.getPath() == null ? "" : u.getPath();
        if (HOST.equals(u.getHost()) && !path.contains("..")) {
            String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
            if (type != null) {
                try {
                    return new WebResourceResponse(type, "utf-8", getAssets().open("www" + path));
                } catch (IOException e) {
                    /* fall through to the 404 */
                }
            }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Map.of(),
                new java.io.ByteArrayInputStream(new byte[0]));
    }

    /** Back closes the open sheet first, then leaves the game running in the background. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.onAndroidBack ? onAndroidBack() : false", used -> {
            if (!"true".equals(used)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onPause() {
        web.evaluateJavascript("try { Main.save() } catch (e) {}", null);
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
