package com.magnate.tv;

import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.text.InputType;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.webkit.ValueCallback;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/** La tele de MAGNATE: abre /tv a pantalla completa y le pasa el botón Atrás del mando. */
public class MainActivity extends Activity {
    private static final int RETRY_MS = 5000;
    // Atrás cierra lo que esté abierto o abre el menú; en la portada devuelve false y se sale de la app
    private static final String BACK = "(function(){function h(i){var e=document.getElementById(i);return !e||e.hidden}"
        + "if(!document.getElementById('intro')||(!h('intro')&&h('menu')&&h('rules')))return false;"
        + "document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));return true})()";

    private final Handler handler = new Handler();
    private SharedPreferences prefs;
    private WebView web;
    private Voice voice;
    private LinearLayout setup;
    private TextView message;
    private EditText address;
    private boolean failed;
    private boolean longBack;

    private final Runnable retry = new Runnable() {
        @Override public void run() { load(); }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getPreferences(MODE_PRIVATE);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.addView(buildWeb());
        root.addView(buildSetup());
        setContentView(root);
        if (server().isEmpty()) showSetup("Escribe la dirección del servidor de MAGNATE."); else load();
    }

    private String server() { return prefs.getString("server", getString(R.string.server)); }

    private View buildWeb() {
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setVisibility(View.INVISIBLE);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // el narrador suena sin tocar nada antes
        s.setUseWideViewPort(true);
        s.setTextZoom(100);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " MagnateTV/1");
        voice = new Voice(web);
        web.addJavascriptInterface(voice, "MagnateVoz");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                String home = Uri.parse(server()).getAuthority();
                return home == null || !home.equals(Uri.parse(url).getAuthority()); // nada sale del juego
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) fail("No encuentro el servidor. ¿Está encendido y en el mismo wifi?");
            }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                if (r.isForMainFrame()) fail("Esa dirección responde, pero no parece MAGNATE.");
            }
            @Override public void onPageFinished(WebView v, String url) {
                if (failed) return;
                setup.setVisibility(View.GONE);
                web.setVisibility(View.VISIBLE);
                web.requestFocus();
            }
        });
        return web;
    }

    private void load() {
        handler.removeCallbacks(retry);
        failed = false;
        web.loadUrl(server() + "/tv");
    }

    private void fail(String text) {
        failed = true;
        showSetup(text + " Lo intento otra vez cada pocos segundos.");
        handler.removeCallbacks(retry);
        handler.postDelayed(retry, RETRY_MS);
    }

    // ---------- dirección del servidor ----------
    private View buildSetup() {
        float d = getResources().getDisplayMetrics().density;
        setup = new LinearLayout(this);
        setup.setOrientation(LinearLayout.VERTICAL);
        setup.setGravity(Gravity.CENTER);
        setup.setBackgroundColor(Color.rgb(0x14, 0x33, 0x7A));
        TextView title = new TextView(this);
        title.setText(R.string.app_name);
        title.setTextSize(54);
        title.setTextColor(Color.rgb(0xFF, 0xC7, 0x2C));
        title.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        message = new TextView(this);
        message.setTextSize(20);
        message.setTextColor(Color.WHITE);
        message.setGravity(Gravity.CENTER);
        message.setPadding(0, (int) (12 * d), 0, (int) (24 * d));
        address = new EditText(this);
        address.setTextSize(24);
        address.setTextColor(Color.WHITE);
        address.setHintTextColor(Color.argb(150, 255, 255, 255));
        address.setHint("192.168.1.50:8080");
        address.setSingleLine(true);
        address.setGravity(Gravity.CENTER);
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setImeOptions(EditorInfo.IME_ACTION_GO);
        address.setOnEditorActionListener(new TextView.OnEditorActionListener() {
            @Override public boolean onEditorAction(TextView v, int action, KeyEvent e) {
                if (action != EditorInfo.IME_ACTION_GO) return false;
                connect();
                return true;
            }
        });
        address.setOnFocusChangeListener(new View.OnFocusChangeListener() {
            @Override public void onFocusChange(View v, boolean on) { if (on) handler.removeCallbacks(retry); } // no interrumpir a quien escribe
        });
        Button go = new Button(this);
        go.setText("Conectar");
        go.setTextSize(22);
        go.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { connect(); }
        });
        setup.addView(title, wrap());
        setup.addView(message, wrap());
        setup.addView(address, new LinearLayout.LayoutParams((int) (420 * d), LinearLayout.LayoutParams.WRAP_CONTENT));
        setup.addView(go, wrap());
        go.setId(View.generateViewId());
        setup.setVisibility(View.GONE);
        setup.setTag(go);
        return setup;
    }

    private LinearLayout.LayoutParams wrap() {
        return new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    }

    private void showSetup(String text) {
        message.setText(text);
        if (setup.getVisibility() == View.VISIBLE) return;
        web.setVisibility(View.INVISIBLE);
        address.setText(server().replaceFirst("^http://", ""));
        setup.setVisibility(View.VISIBLE);
        ((View) setup.getTag()).requestFocus();
    }

    private void connect() {
        String t = address.getText().toString().trim().replaceAll("/+$", "").replaceAll("/tv$", "");
        if (t.isEmpty()) { message.setText("Escribe la dirección, por ejemplo 192.168.1.50:8080"); return; }
        if (!t.matches("(?i)https?://.*")) t = "http://" + t;
        prefs.edit().putString("server", t).apply();
        message.setText("Conectando…");
        load();
    }

    // ---------- mando ----------
    @Override public boolean onKeyDown(int code, KeyEvent e) {
        if (code == KeyEvent.KEYCODE_BACK) { if (e.getRepeatCount() == 0) longBack = false; e.startTracking(); return true; }
        return super.onKeyDown(code, e);
    }

    /** Mantener Atrás pulsado permite cambiar de servidor. */
    @Override public boolean onKeyLongPress(int code, KeyEvent e) {
        if (code != KeyEvent.KEYCODE_BACK) return super.onKeyLongPress(code, e);
        longBack = true;
        web.loadUrl("about:blank");
        failed = true;
        showSetup("Cambia la dirección del servidor o pulsa Conectar para volver.");
        return true;
    }

    @Override public boolean onKeyUp(int code, KeyEvent e) {
        if (code != KeyEvent.KEYCODE_BACK) return super.onKeyUp(code, e);
        if (longBack || e.isCanceled()) return true;
        if (web.getVisibility() != View.VISIBLE) { finish(); return true; }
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
    @Override protected void onPause() { super.onPause(); voice.stop(); web.onPause(); handler.removeCallbacks(retry); }
    @Override protected void onResume() { super.onResume(); web.onResume(); if (failed && !longBack) handler.postDelayed(retry, RETRY_MS); }
    @Override protected void onDestroy() { handler.removeCallbacks(retry); voice.close(); web.destroy(); super.onDestroy(); }
}
