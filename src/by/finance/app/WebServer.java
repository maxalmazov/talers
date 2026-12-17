package by.finance.app;

import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The app for a computer on the same network. Plain Java, so it can be tested without a phone.
 * Nothing but the login page is served before the code shown on the phone has been typed;
 * one browser session and one open page at a time may write.
 */
final class WebServer {
    interface Api {
        byte[] asset(String path);
        /** The result as JSON text, or null for a method the computer may not call. */
        String call(String method, JSONArray args) throws Exception;
        String upload(String kind, byte[] bytes) throws Exception;
        void tooManyTries();
    }

    private static final int MAX_BODY = 40 * 1024 * 1024, TRIES = 5;
    /** A login lasts 12 hours, then the code is asked again. */
    static final long TOKEN_LIFE = 12 * 3600 * 1000L;
    /* only the app's own files run; inline styles are used by the interface, inline scripts never */
    private static final String CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            + "img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; "
            + "form-action 'self'; frame-ancestors 'none'";
    private final Api api;
    private final ServerSocket socket;
    private final ExecutorService pool = Executors.newFixedThreadPool(8);
    private final SecureRandom random = new SecureRandom();
    final String host, code;
    private volatile String token, page = "";
    private volatile long since;
    private int fails;

    WebServer(Api api, InetAddress address, int port) throws IOException {
        this.api = api;
        ServerSocket s = null;
        for (int i = 0; s == null; i++) {
            try { s = new ServerSocket(port == 0 ? 0 : port + i, 16, address); }
            catch (IOException e) { if (i >= 9) throw e; }
        }
        socket = s;
        host = address.getHostAddress() + ":" + socket.getLocalPort();
        code = String.format(java.util.Locale.ROOT, "%06d", random.nextInt(1000000));
        new Thread() { public void run() { accept(); } }.start();
    }

    void stop() {
        try { socket.close(); } catch (IOException ignored) { }
        pool.shutdown();
    }

    private void accept() {
        while (!socket.isClosed()) {
            try {
                final Socket c = socket.accept();
                pool.execute(new Runnable() {
                    public void run() {
                        try {
                            c.setSoTimeout(15000);
                            serve(c.getInputStream(), c.getOutputStream());
                        } catch (Exception ignored) {
                        } finally {
                            try { c.close(); } catch (IOException ignored) { }
                        }
                    }
                });
            } catch (Exception e) {
                if (socket.isClosed()) return;
            }
        }
    }

    private static String line(InputStream in) throws IOException {
        StringBuilder b = new StringBuilder();
        for (int c; (c = in.read()) != '\n'; ) {
            if (c < 0 || b.length() > 8000) throw new IOException("bad request");
            if (c != '\r') b.append((char) c);
        }
        return b.toString();
    }

    private void serve(InputStream raw, OutputStream out) throws Exception {
        InputStream in = new BufferedInputStream(raw);
        String[] first = line(in).split(" ");
        HashMap<String, String> head = new HashMap<>();
        for (String l; !(l = line(in)).isEmpty(); ) {
            int i = l.indexOf(':');
            if (i > 0) head.put(l.substring(0, i).toLowerCase(java.util.Locale.ROOT), l.substring(i + 1).trim());
            if (head.size() > 64) return;
        }
        String method = first[0], url = first[1];
        String path = url.split("\\?", 2)[0];
        // another site's name pointing at this address, or another site's page posting here
        String origin = head.get("origin");
        if (!host.equals(head.get("host")) || origin != null && !origin.equals("null") && !origin.equals("http://" + host)) {
            send(out, "403 Forbidden", "text/plain", new byte[0], "");
            return;
        }
        boolean in_ = token != null && System.currentTimeMillis() - since < TOKEN_LIFE
                && same("talers=" + token, cookie(head.get("cookie")));
        int length = head.containsKey("content-length") ? Integer.parseInt(head.get("content-length")) : 0;
        if (length < 0 || length > (in_ ? MAX_BODY : 1000)) {
            send(out, "413 Too Large", "text/plain", new byte[0], "");
            return;
        }
        byte[] body = new byte[length];
        new DataInputStream(in).readFully(body);

        if (method.equals("POST") && path.equals("/login")) {
            login(new String(body, "UTF-8"), out);
        } else if (!in_) {
            if (method.equals("GET") && path.equals("/")) file(out, "pc/login.html");
            else if (method.equals("GET") && path.equals("/pc/login.js")) file(out, "pc/login.js");
            else send(out, "401 Unauthorized", "text/plain", new byte[0], "");
        } else if (method.equals("GET")) {
            String name = path.equals("/") ? "index.html" : path.substring(1);
            if (name.matches("index\\.html|app\\.css|chart\\.js|(js|pc)(/[A-Za-z0-9_-]+)+\\.(js|css)")) file(out, name);
            else send(out, "404 Not Found", "text/plain", new byte[0], "");
        } else if (method.equals("POST") && "1".equals(head.get("x-talers"))) {
            try {
                String result;
                if (path.equals("/api")) {
                    JSONObject q = new JSONObject(new String(body, "UTF-8"));
                    String m = q.getString("m"), from = head.containsKey("x-page") ? head.get("x-page") : "";
                    if (m.equals("dbLoad")) page = from;
                    else if (m.matches("dbWrite|compact|keepBase|prunePhotos") && !page.equals(from)) {
                        send(out, "409 Conflict", "text/plain", new byte[0], "");
                        return;
                    }
                    result = api.call(m, q.getJSONArray("a"));
                } else {
                    result = path.equals("/upload") ? api.upload(url.endsWith("kind=photo") ? "photo" : "file", body) : null;
                }
                if (result == null) send(out, "404 Not Found", "text/plain", new byte[0], "");
                else send(out, "200 OK", "application/json", ("{\"r\":" + result + "}").getBytes("UTF-8"), "");
            } catch (Exception e) {
                send(out, "500 Error", "text/plain", String.valueOf(e.getMessage()).getBytes("UTF-8"), "");
            }
        } else {
            send(out, "403 Forbidden", "text/plain", new byte[0], "");
        }
    }

    private static String cookie(String header) {
        if (header != null) for (String c : header.split(";")) if (c.trim().startsWith("talers=")) return c.trim();
        return "";
    }

    private static boolean same(String a, String b) throws IOException {
        return MessageDigest.isEqual(a.getBytes("UTF-8"), b.getBytes("UTF-8"));
    }

    private synchronized void login(String form, OutputStream out) throws IOException {
        if (fails < TRIES && same(form.trim(), "code=" + code)) {
            byte[] b = new byte[24];
            random.nextBytes(b);
            StringBuilder t = new StringBuilder();
            for (byte x : b) t.append(String.format("%02x", x & 255));
            token = t.toString();
            since = System.currentTimeMillis();
            fails = 0;
            send(out, "303 See Other", "text/plain", new byte[0],
                    "Location: /\r\nSet-Cookie: talers=" + token + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" + TOKEN_LIFE / 1000 + "\r\n");
        } else {
            fails++;
            send(out, "303 See Other", "text/plain", new byte[0], "Location: /?wrong\r\n");
            if (fails >= TRIES) api.tooManyTries();
        }
    }

    private void file(OutputStream out, String name) throws IOException {
        byte[] data = api.asset(name);
        if (data == null) {
            send(out, "404 Not Found", "text/plain", new byte[0], "");
            return;
        }
        if (name.equals("index.html")) {
            // the computer's bridge must exist before the first script, its layout after the last
            data = new String(data, "UTF-8")
                    .replace("<script src=\"chart.js\">", "<script src=\"pc/bridge.js\"></script><script src=\"chart.js\">")
                    .replace("<script src=\"js/app.js\">", "<script src=\"js/pc.js\">")
                    .replace("</body>", "<link rel=\"stylesheet\" href=\"pc/pc.css\"></body>")
                    .getBytes("UTF-8");
        }
        String type = name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" : "text/html";
        send(out, "200 OK", type + "; charset=utf-8", data, "");
    }

    private void send(OutputStream out, String status, String type, byte[] body, String extra) throws IOException {
        out.write(("HTTP/1.1 " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length
                + "\r\nConnection: close\r\nCache-Control: no-store\r\nX-Frame-Options: DENY\r\nX-Content-Type-Options: nosniff\r\n"
                + "Referrer-Policy: no-referrer\r\nContent-Security-Policy: " + CSP + "\r\n" + extra + "\r\n").getBytes("UTF-8"));
        out.write(body);
        out.flush();
    }
}
