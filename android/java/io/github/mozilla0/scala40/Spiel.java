package io.github.mozilla0.scala40;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/** Zeigt das Spiel aus den mitgelieferten Dateien im Vollbild. Internet braucht es nur, um mit anderen zu spielen. */
public class Spiel extends Activity {
    // Von Google für App-Dateien reserviert, führt nie ins Netz. https braucht es, damit Module, Verschlüsselung und Speicher funktionieren.
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START = "https://" + HOST + "/index.html";
    // Zurück-Taste: Dialog schliessen oder Menü öffnen, auf der Startseite die App verlassen
    private static final String ZURUECK = "window.scalaBack ? scalaBack() : false";
    private static final Map<String, String> TYP = new HashMap<>();

    static {
        TYP.put("html", "text/html");
        TYP.put("js", "text/javascript");
        TYP.put("mp3", "audio/mpeg");
        TYP.put("css", "text/css");
        TYP.put("svg", "image/svg+xml");
        TYP.put("png", "image/png");
        TYP.put("webmanifest", "application/manifest+json");
        TYP.put("woff2", "font/woff2");
    }

    private WebView web;

    @Override
    protected void onCreate(Bundle stand) {
        super.onCreate(stand);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(13, 63, 51));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.setWebViewClient(new Dateien());
        web.addJavascriptInterface(new Bruecke(), "ScalaApp");
        // Handys bleiben im Hochformat, Tablets dürfen drehen
        if (getResources().getConfiguration().smallestScreenWidthDp < 600) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        }
        final FrameLayout rahmen = new FrameLayout(this);
        rahmen.setBackgroundColor(Color.rgb(13, 63, 51));
        rahmen.addView(web);
        if (Build.VERSION.SDK_INT >= 30) {
            // Im Vollbild schiebt Android den Inhalt nicht selbst über die Tastatur
            rahmen.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View v, WindowInsets raender) {
                    v.setPadding(0, 0, 0, raender.getInsets(WindowInsets.Type.ime()).bottom);
                    return raender;
                }
            });
        }
        setContentView(rahmen);
        web.requestFocus();
        web.loadUrl(START);
    }

    /** Vom Spiel aus aufrufbar. Im WebView läuft nur das mitgelieferte Spiel, fremde Seiten öffnen im Browser. */
    private class Bruecke {
        @JavascriptInterface
        public void teilen(String text) {
            Intent senden = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
            startActivity(Intent.createChooser(senden, null));
        }
    }

    private class Dateien extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest anfrage) {
            Uri u = anfrage.getUrl();
            if (!HOST.equals(u.getHost())) {
                return null;
            }
            String pfad = u.getPath();
            String datei = pfad == null || pfad.isEmpty() ? "" : pfad.substring(1);
            String typ = TYP.get(datei.substring(datei.lastIndexOf('.') + 1));
            boolean text = typ != null && typ.startsWith("text/");
            try {
                return new WebResourceResponse(
                        typ == null ? "application/octet-stream" : typ,
                        text ? "utf-8" : null,
                        getAssets().open(datei));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                        new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest anfrage) {
            if (HOST.equals(anfrage.getUrl().getHost())) {
                return false;
            }
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, anfrage.getUrl()));
            } catch (ActivityNotFoundException e) {
                // kein Browser vorhanden, zum Beispiel auf dem Fernseher
            }
            return true;
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail grund) {
            // Bei knappem Speicher beendet Android die Anzeige: neu starten statt abstürzen
            recreate();
            return true;
        }
    }

    @Override
    public void onWindowFocusChanged(boolean da) {
        super.onWindowFocusChanged(da);
        if (da) {
            vollbild();
        }
    }

    @SuppressWarnings("deprecation")
    private void vollbild() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.systemBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript(ZURUECK, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String erledigt) {
                if (!"true".equals(erledigt)) {
                    moveTaskToBack(true);
                }
            }
        });
    }

    @Override
    protected void onPause() {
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
