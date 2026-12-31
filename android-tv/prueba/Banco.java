package com.magnate.tv;

import java.io.*;
import java.net.URLDecoder;
import java.net.URLEncoder;

/** Hace de Android en las pruebas: une el servidor web de la app con las salas por la entrada y salida estándar. */
public class Banco implements Server.Bridge {
    static Server server;
    static synchronized void say(String op, int id, String t) throws RuntimeException {
        try { System.out.println(op + " " + id + " " + URLEncoder.encode(t, "UTF-8")); } catch (IOException e) { throw new RuntimeException(e); }
    }
    public InputStream open(String p) throws IOException { return new FileInputStream("/www/" + p); }
    public void opened(int id) { say("O", id, ""); }
    public void heard(int id, String t) { say("H", id, t); }
    public void shut(int id) { say("S", id, ""); }
    public void qr(int id, String t) { say("Q", id, t); }
    public String lanUrl() { return "http://192.168.1.50:8383"; }
    public String version() { return "prueba"; }
    public static void main(String[] a) throws Exception {
        server = new Server(new Banco(), 8383);
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
        for (String l; (l = in.readLine()) != null;) {
            String[] p = l.split(" ", 3);
            if (p[0].equals("R")) server.ready();
            else if (p[0].equals("M")) server.send(Integer.parseInt(p[1]), URLDecoder.decode(p[2], "UTF-8"));
            else if (p[0].equals("Q")) server.drawn(Integer.parseInt(p[1]), URLDecoder.decode(p[2], "UTF-8"));
        }
        server.close();
    }
}
