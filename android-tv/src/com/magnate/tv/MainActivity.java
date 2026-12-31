package com.magnate.tv;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.io.IOException;

/** MAGNATE entero en la tele: aloja la partida (Host) y enseña el tablero a pantalla completa. */
public class MainActivity extends Activity {
    private static final int LOOK_MS = 15000;
    // Atrás cierra lo que esté abierto o abre el menú; en la portada devuelve false y se sale de la app
    private static final String BACK = "(function(){function h(i){var e=document.getElementById(i);return !e||e.hidden}"
        + "if(!document.getElementById('intro')||(!h('intro')&&h('menu')&&h('rules')))return false;"
        + "document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));return true})()";

    private final Handler handler = new Handler();
    private WebView web;
    private WebView back;
    private Voice voice;
    private Host host;
    private String address = "";

    // Si la tele cambia de red, el QR tiene que llevar a la dirección nueva
    private final Runnable look = new Runnable() {
        @Override public void run() {
            String now = host.lanUrl();
            if (!now.isEmpty() && !now.equals(address)) { address = now; web.loadUrl(host.home() + "/tv"); }
            handler.postDelayed(this, LOOK_MS);
        }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        // La página de las salas ocupa un punto detrás del tablero: si no estuviera a la vista, Android ralentizaría sus relojes
        back = new WebView(this);
        root.addView(back, new FrameLayout.LayoutParams(1, 1));
        root.addView(buildWeb());
        setContentView(root);
        try {
            host = new Host(this, back, new Runnable() {
                @Override public void run() {
                    address = host.lanUrl();
                    web.loadUrl(host.home() + "/tv");
                    web.requestFocus();
                    handler.postDelayed(look, LOOK_MS);
                }
            });
        } catch (IOException e) {
            TextView t = new TextView(this);
            t.setText("MAGNATE no ha podido arrancar. Reinicia la tele y vuelve a abrirlo.");
            t.setTextSize(26);
            t.setTextColor(Color.WHITE);
            t.setGravity(Gravity.CENTER);
            root.addView(t);
        }
    }

    private View buildWeb() {
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // el narrador suena sin tocar nada antes
        s.setUseWideViewPort(true);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " MagnateTV/2");
        voice = new Voice(web);
        web.addJavascriptInterface(voice, "MagnateVoz");
        web.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage m) { android.util.Log.i("MAGNATE", m.message()); return true; }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return host == null || !Uri.parse(host.home()).getAuthority().equals(Uri.parse(url).getAuthority()); // nada sale del juego
            }
        });
        return web;
    }

    // ---------- mando ----------
    @Override public boolean onKeyDown(int code, KeyEvent e) {
        if (code == KeyEvent.KEYCODE_BACK) { e.startTracking(); return true; }
        return super.onKeyDown(code, e);
    }
    @Override public boolean onKeyUp(int code, KeyEvent e) {
        if (code != KeyEvent.KEYCODE_BACK) return super.onKeyUp(code, e);
        if (e.isCanceled()) return true;
        web.evaluateJavascript(BACK, new ValueCallback<String>() {
            @Override public void onReceiveValue(String used) { if (!"true".equals(used)) finish(); }
        });
        return true;
    }

    // ---------- ciclo de vida ----------
    @Override public void onWindowFocusChanged(boolean on) {
        super.onWindowFocusChanged(on);
        if (on) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
    // Las salas no se detienen al salir a otra app: solo el tablero y la voz
    @Override protected void onPause() { super.onPause(); voice.stop(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (host != null) host.close();
        voice.close(); web.destroy(); back.destroy();
        super.onDestroy();
    }
}
