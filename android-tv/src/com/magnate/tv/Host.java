package com.magnate.tv;

import android.annotation.SuppressLint;
import android.content.Context;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Collections;
import org.json.JSONArray;
import org.json.JSONObject;

/** Une el servidor web con las salas, que corren en una página propia de la tele sin nada que ver. */
class Host implements Server.Bridge {
    private static final int PORT = 8383;
    private final Context context;
    private final WebView web;
    private final File dir;
    private final Runnable whenReady;
    private final String version;
    private final Server server;
    private volatile boolean closed;

    @SuppressLint("SetJavaScriptEnabled")
    Host(Context c, WebView page, Runnable onReady) throws IOException {
        context = c.getApplicationContext();
        web = page;
        whenReady = onReady;
        dir = new File(context.getFilesDir(), "salas");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("sin carpeta para guardar");
        version = text(open("version.txt"));
        web.getSettings().setJavaScriptEnabled(true);
        web.addJavascriptInterface(this, "MagnateHost");
        server = new Server(this, PORT);
        web.loadUrl(home() + "/server/host.html");
    }

    String home() { return "http://127.0.0.1:" + server.port(); }
    void close() { closed = true; server.close(); }

    private static String text(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0;) all.write(b, 0, n);
            return all.toString("UTF-8");
        } finally { in.close(); }
    }
    private void run(final String js) {
        web.post(new Runnable() { @Override public void run() { if (!closed) web.evaluateJavascript(js, null); } });
    }

    // ---------- lo que pide el servidor web ----------
    @Override public InputStream open(String path) throws IOException { return context.getAssets().open("www/" + path); }
    @Override public void opened(int id) { run("hostOpen(" + id + ")"); }
    @Override public void heard(int id, String t) { run("hostHear(" + id + "," + JSONObject.quote(t) + ")"); }
    @Override public void shut(int id) { run("hostShut(" + id + ")"); }
    @Override public void qr(int id, String t) { run("hostQr(" + id + "," + JSONObject.quote(t) + ")"); }
    /** La dirección en el wifi o el cable; nunca la de una VPN, a la que los móviles no llegan. */
    @Override public String lanUrl() {
        String best = "";
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || !n.getName().matches("(wlan|eth).*")) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (a instanceof Inet4Address && a.isSiteLocalAddress() && (best.isEmpty() || n.getName().startsWith("eth"))) best = a.getHostAddress();
                }
            }
        } catch (IOException e) { return ""; }
        return best.isEmpty() ? "" : "http://" + best + ":" + server.port();
    }

    // ---------- lo que piden las salas ----------
    @JavascriptInterface public void ready() { server.ready(); web.post(whenReady); }
    @JavascriptInterface public void send(int id, String t) { server.send(id, t); }
    @JavascriptInterface public void qrDone(int id, String svg) { server.drawn(id, svg); }
    @JavascriptInterface @Override public String version() { return version; }
    private File file(String code) {
        if (!code.matches("[A-Z]{4}")) throw new IllegalArgumentException("sala");
        return new File(dir, code + ".json");
    }
    @JavascriptInterface public String list() {
        JSONArray out = new JSONArray();
        String[] names = dir.list();
        if (names != null) for (String n : names) if (n.matches("[A-Z]{4}\\.json")) out.put(n.substring(0, 4));
        return out.toString();
    }
    @JavascriptInterface public String read(String code) {
        try { return text(new FileInputStream(file(code))); } catch (IOException e) { return ""; }
    }
    @JavascriptInterface public boolean write(String code, String json) {
        File tmp = new File(dir, code + ".tmp");
        try {
            FileOutputStream o = new FileOutputStream(tmp);
            try { o.write(json.getBytes("UTF-8")); o.getFD().sync(); } finally { o.close(); }
            return tmp.renameTo(file(code));
        } catch (IOException e) { return false; }
    }
    @JavascriptInterface public void remove(String code) { file(code).delete(); }
}
