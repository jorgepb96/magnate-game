package com.magnate.tv;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/** Servidor web de la app: páginas, WebSocket y poco más. Las reglas y las salas van aparte, en JavaScript. */
class Server {
    /** Lo que le hace falta de fuera. Los avisos llegan desde varios hilos. */
    interface Bridge {
        InputStream open(String path) throws IOException;
        void opened(int id);
        void heard(int id, String text);
        void shut(int id);
        void qr(int id, String text);
        String lanUrl();
        String version();
    }

    private static final int MAX_CLIENTS = 64;
    private static final int MAX_MESSAGE = 16 * 1024;
    private static final int PING_MS = 10000;
    private static final int SILENCE_MS = 25000;
    private static final String HEADERS = "X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n"
        + "Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; base-uri 'none'; form-action 'self'\r\n";

    private final Bridge app;
    private final ServerSocket socket;
    private final CountDownLatch ready = new CountDownLatch(1);
    private final Map<Integer, Client> clients = new ConcurrentHashMap<>();
    private final Map<Integer, BlockingQueue<String>> drawings = new ConcurrentHashMap<>();
    private final AtomicInteger ids = new AtomicInteger();
    private final AtomicInteger busy = new AtomicInteger();
    private volatile boolean closed;

    /** Ocupa el primer puerto libre desde el que se le pide. */
    Server(Bridge bridge, int first) throws IOException {
        app = bridge;
        ServerSocket s = null;
        for (int p = first; s == null; p++) {
            ServerSocket t = new ServerSocket();
            t.setReuseAddress(true);
            try { t.bind(new InetSocketAddress(p), 50); s = t; } catch (IOException e) { t.close(); if (p >= first + 9) throw e; }
        }
        socket = s;
        spawn("puerta", new Runnable() { @Override public void run() { accept(); } });
        spawn("latido", new Runnable() { @Override public void run() { beat(); } });
    }

    int port() { return socket.getLocalPort(); }
    /** Las salas ya están cargadas: se puede atender a la gente. */
    void ready() { ready.countDown(); }
    void send(int id, String text) { Client c = clients.get(id); if (c != null) c.put(1, bytes(text)); }
    void drawn(int id, String svg) { BlockingQueue<String> q = drawings.get(id); if (q != null) q.offer(svg); }

    void close() {
        closed = true;
        quiet(socket);
        for (Client c : clients.values()) quiet(c.socket);
    }

    private static void spawn(String name, Runnable r) { Thread t = new Thread(r, "magnate-" + name); t.setDaemon(true); t.start(); }
    private static void quiet(java.io.Closeable c) { try { c.close(); } catch (IOException e) { /* ya estaba cerrado */ } }
    private static byte[] bytes(String s) { try { return s.getBytes("UTF-8"); } catch (java.io.UnsupportedEncodingException e) { throw new IllegalStateException(e); } }

    private void accept() {
        while (!closed) {
            final Socket s;
            try { s = socket.accept(); } catch (IOException e) { if (closed) return; continue; }
            if (busy.incrementAndGet() > MAX_CLIENTS) { busy.decrementAndGet(); quiet(s); continue; }
            spawn("cliente", new Runnable() {
                @Override public void run() {
                    try { s.setTcpNoDelay(true); s.setSoTimeout(10000); serve(s); }
                    catch (IOException | RuntimeException e) { /* se fue o mandó algo sin sentido */ }
                    finally { quiet(s); busy.decrementAndGet(); }
                }
            });
        }
    }

    private void beat() {
        while (!closed) {
            try { Thread.sleep(PING_MS); } catch (InterruptedException e) { return; }
            for (Client c : clients.values()) c.put(9, new byte[0]);
        }
    }

    // ---------- HTTP ----------
    private static String line(InputStream in, int[] left) throws IOException {
        StringBuilder b = new StringBuilder();
        for (int c; (c = in.read()) != '\n';) {
            if (c < 0 || --left[0] < 0) throw new IOException("cabecera incompleta o demasiado larga");
            if (c != '\r') b.append((char) c);
        }
        return b.toString();
    }

    private static void reply(OutputStream out, String status, String type, String extra, byte[] body, boolean head) throws IOException {
        out.write(bytes("HTTP/1.1 " + status + "\r\n" + HEADERS + extra + "Content-Type: " + type + "\r\nContent-Length: " + body.length + "\r\n\r\n"));
        if (!head) out.write(body);
        out.flush();
    }

    private void serve(Socket s) throws IOException {
        InputStream in = new java.io.BufferedInputStream(s.getInputStream());
        OutputStream out = new java.io.BufferedOutputStream(s.getOutputStream());
        int[] left = {8192};
        String[] first = line(in, left).split(" ");
        Map<String, String> h = new HashMap<>();
        for (String l; !(l = line(in, left)).isEmpty();) {
            int k = l.indexOf(':');
            if (k > 0) h.put(l.substring(0, k).trim().toLowerCase(Locale.ROOT), l.substring(k + 1).trim());
        }
        String text = "text/plain; charset=utf-8";
        if (first.length != 3) { reply(out, "400 Bad Request", text, "", new byte[0], false); return; }
        boolean head = first[0].equals("HEAD");
        if (!head && !first[0].equals("GET")) { reply(out, "405 Method Not Allowed", text, "", bytes("Método no permitido"), false); return; }
        int q = first[1].indexOf('?');
        String path = q < 0 ? first[1] : first[1].substring(0, q);
        String query = q < 0 ? "" : first[1].substring(q + 1);
        boolean here = s.getInetAddress().isLoopbackAddress();

        if (path.equals("/ws")) { talk(s, in, out, h); return; }
        if (path.equals("/health")) { reply(out, "200 OK", text, "", bytes("ok"), head); return; }
        if (path.equals("/config")) {
            reply(out, "200 OK", "application/json", "Cache-Control: no-store\r\n", bytes("{\"publicUrl\":\"\",\"lanUrl\":\"" + app.lanUrl() + "\"}"), head);
            return;
        }
        if (path.equals("/qr.svg")) {
            String svg = drawQr(query);
            if (svg.isEmpty()) reply(out, "400 Bad Request", text, "", bytes("QR no válido"), head);
            else reply(out, "200 OK", "image/svg+xml", "", bytes(svg), head);
            return;
        }
        if (path.equals("/")) path = "/index.html";
        else if (path.equals("/tv")) path = "/tv.html";
        // El servidor en sí solo lo abre la propia tele
        boolean ok = path.matches("/[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)?(\\.[A-Za-z0-9]+)+") && (here || !path.startsWith("/server/"));
        byte[] body = ok ? read(path) : null;
        if (body == null) { reply(out, "404 Not Found", text, "", bytes("No encontrado"), head); return; }
        String etag = "\"" + app.version() + "\"";
        String extra = "ETag: " + etag + "\r\nCache-Control: " + (path.startsWith("/fonts/") ? "public, max-age=604800" : "no-cache") + "\r\n";
        if (etag.equals(h.get("if-none-match"))) { out.write(bytes("HTTP/1.1 304 Not Modified\r\n" + HEADERS + extra + "\r\n")); out.flush(); return; }
        reply(out, "200 OK", type(path), extra, body, head);
    }

    private byte[] read(String path) {
        try (InputStream in = app.open(path.substring(1))) {
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            byte[] b = new byte[16384];
            for (int n; (n = in.read(b)) > 0;) all.write(b, 0, n);
            return all.toByteArray();
        } catch (IOException e) { return null; }
    }

    private static String type(String p) {
        if (p.endsWith(".html")) return "text/html; charset=utf-8";
        if (p.endsWith(".js")) return "text/javascript; charset=utf-8";
        if (p.endsWith(".css")) return "text/css; charset=utf-8";
        if (p.endsWith(".svg")) return "image/svg+xml";
        return p.endsWith(".woff2") ? "font/woff2" : "application/octet-stream";
    }

    private String drawQr(String query) throws IOException {
        String t = "";
        for (String kv : query.split("&")) if (kv.startsWith("t=")) t = URLDecoder.decode(kv.substring(2), "UTF-8");
        if (t.isEmpty() || t.length() > 300) return "";
        int id = ids.incrementAndGet();
        BlockingQueue<String> box = new ArrayBlockingQueue<>(1);
        drawings.put(id, box);
        try {
            if (!ready.await(8, TimeUnit.SECONDS)) return "";
            app.qr(id, t);
            String svg = box.poll(5, TimeUnit.SECONDS);
            return svg == null ? "" : svg;
        } catch (InterruptedException e) { return ""; } finally { drawings.remove(id); }
    }

    // ---------- WebSocket ----------
    private void talk(Socket s, InputStream in, OutputStream out, Map<String, String> h) throws IOException {
        String key = h.get("sec-websocket-key");
        if (key == null || !"websocket".equalsIgnoreCase(h.get("upgrade"))) { reply(out, "426 Upgrade Required", "text/plain", "", new byte[0], false); return; }
        try { if (!ready.await(8, TimeUnit.SECONDS)) return; } catch (InterruptedException e) { return; }
        String accept;
        try { accept = base64(MessageDigest.getInstance("SHA-1").digest(bytes(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))); }
        catch (GeneralSecurityException e) { throw new IOException(e); }
        out.write(bytes("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n"));
        out.flush();
        s.setSoTimeout(SILENCE_MS); // responde a los latidos aunque no juegue; si calla, se ha ido
        final Client c = new Client(s, out);
        final int id = ids.incrementAndGet();
        clients.put(id, c);
        spawn("envio", new Runnable() { @Override public void run() { c.pump(); } });
        app.opened(id);
        try { listen(id, c, in); } finally { clients.remove(id); c.stop(); app.shut(id); }
    }

    private void listen(int id, Client c, InputStream in) throws IOException {
        ByteArrayOutputStream whole = new ByteArrayOutputStream();
        while (!closed) {
            int a = in.read(); int b = in.read();
            if (a < 0 || b < 0 || (b & 0x80) == 0 || (a & 0x70) != 0) return;
            long n = b & 0x7f;
            if (n >= 126) { int k = n == 126 ? 2 : 8; n = 0; while (k-- > 0) n = n << 8 | one(in); }
            if (n < 0 || n + whole.size() > MAX_MESSAGE) return;
            byte[] mask = new byte[4]; full(in, mask);
            byte[] d = new byte[(int) n]; full(in, d);
            for (int k = 0; k < d.length; k++) d[k] ^= mask[k & 3];
            int op = a & 15;
            if (op == 8) { c.put(8, d.length > 125 ? new byte[0] : d); return; }
            if (op == 9) c.put(10, d.length > 125 ? new byte[0] : d);
            if (op > 2) continue;
            whole.write(d);
            if ((a & 0x80) == 0) continue;
            app.heard(id, new String(whole.toByteArray(), "UTF-8"));
            whole.reset();
        }
    }
    private static int one(InputStream in) throws IOException { int v = in.read(); if (v < 0) throw new IOException("cortado"); return v; }
    private static void full(InputStream in, byte[] d) throws IOException {
        for (int k = 0; k < d.length;) { int n = in.read(d, k, d.length - k); if (n < 0) throw new IOException("cortado"); k += n; }
    }

    private static String base64(byte[] d) {
        String abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        StringBuilder s = new StringBuilder();
        for (int k = 0; k < d.length; k += 3) {
            int v = (d[k] & 255) << 16 | (k + 1 < d.length ? (d[k + 1] & 255) << 8 : 0) | (k + 2 < d.length ? d[k + 2] & 255 : 0);
            s.append(abc.charAt(v >> 18)).append(abc.charAt(v >> 12 & 63));
            s.append(k + 1 < d.length ? abc.charAt(v >> 6 & 63) : '=').append(k + 2 < d.length ? abc.charAt(v & 63) : '=');
        }
        return s.toString();
    }

    /** Cada conexión escribe en su propio hilo: un móvil lento no frena a los demás. */
    private static class Client {
        private final Socket socket;
        private final OutputStream out;
        private final BlockingQueue<byte[]> queue = new ArrayBlockingQueue<>(600);
        private volatile boolean over;

        Client(Socket s, OutputStream o) { socket = s; out = o; }

        void put(int op, byte[] d) {
            int extra = d.length < 126 ? 2 : d.length < 65536 ? 4 : 10;
            byte[] f = new byte[extra + d.length];
            f[0] = (byte) (0x80 | op);
            f[1] = (byte) (extra == 2 ? d.length : extra == 4 ? 126 : 127);
            for (int k = extra - 1, v = d.length; k > 1; k--, v >>>= 8) f[k] = (byte) v;
            System.arraycopy(d, 0, f, extra, d.length);
            if (!queue.offer(f)) quiet(socket); // no lee: que vuelva a conectar
        }
        void pump() {
            try {
                while (!over || !queue.isEmpty()) {
                    byte[] f = queue.poll(1, TimeUnit.SECONDS);
                    if (f == null) continue;
                    out.write(f);
                    if (queue.isEmpty()) out.flush();
                }
            } catch (IOException | InterruptedException e) { quiet(socket); }
        }
        void stop() { over = true; }
    }
}
