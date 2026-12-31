package by.finance.app;

import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.HashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLServerSocket;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The app for a computer on the same network. Plain Java, so it can be tested without a phone.
 * Nothing but the login page is served before the code shown on the phone has been typed, and
 * one browser session at a time is let in. Several of its pages may write: FinanceDb refuses a
 * change made on data that is not current any more.
 * A code lets in once: the phone shows a new one after every login. The connection ends by itself when
 * nobody has done anything on the computer for half an hour, and when the computer logs out.
 *
 * With a certificate (Tls) the app is served over HTTPS only. The plain address then answers with one
 * page: where to go and the certificate to install; the code is never asked for there.
 */
final class WebServer {
    interface Api {
        byte[] asset(String path);
        /** The result as JSON text, or null for a method the computer may not call. */
        String call(String method, JSONArray args) throws Exception;
        String upload(String kind, byte[] bytes) throws Exception;
        void tooManyTries();
        /** A computer has just logged in; the code is another one now. */
        void loggedIn();
        /** The computer logged out, or nobody did anything there for too long. The server is stopped. */
        void done();
    }

    /** The server's certificate, and the authority's one for the computer to trust. */
    static final class Tls {
        final SSLContext context;
        final byte[] authority;
        final String sha1, sha256;
        Tls(SSLContext context, byte[] authority, String sha1, String sha256) {
            this.context = context;
            this.authority = authority;
            this.sha1 = sha1;
            this.sha256 = sha256;
        }
    }

    private static final int MAX_BODY = 40 * 1024 * 1024, TRIES = 5;
    /** A login lasts 12 hours, then the code is asked again. */
    static final long TOKEN_LIFE = 12 * 3600 * 1000L;
    /** So long without anything done on the computer ends the connection. */
    static final long IDLE = 30 * 60 * 1000L;
    /* only the app's own files run; inline styles are used by the interface, inline scripts never */
    private static final String CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            + "img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; "
            + "form-action 'self'; frame-ancestors 'none'";
    private final Api api;
    private final ServerSocket socket, plain;
    private final ExecutorService pool = Executors.newFixedThreadPool(16);
    private final SecureRandom random = new SecureRandom();
    /** null without encryption */
    final Tls tls;
    /** Address and port of the app, and of the page about the certificate (the same without one). */
    final String host, plainHost;
    volatile String code;
    volatile long idleLimit = IDLE;
    private volatile String token;
    private volatile long since;
    /** When somebody last did something on the computer (or the connection was turned on). */
    private volatile long seen = now();
    private int fails;

    WebServer(Api api, InetAddress address, int port) throws IOException {
        this(api, address, port, 0, null);
    }

    WebServer(Api api, InetAddress address, int port, int securePort, Tls tls) throws IOException {
        this.api = api;
        this.tls = tls;
        ServerSocket open = listen(address, port, null);
        plainHost = address.getHostAddress() + ":" + open.getLocalPort();
        if (tls == null) {
            socket = open;
            plain = null;
        } else {
            plain = open;
            try { socket = listen(address, securePort, tls); }
            catch (IOException e) { open.close(); throw e; }
        }
        host = address.getHostAddress() + ":" + socket.getLocalPort();
        code = newCode();
        new Thread() { public void run() { accept(socket); } }.start();
        Thread watch = new Thread() { public void run() { watch(); } };
        watch.setDaemon(true);
        watch.start();
        if (plain != null) new Thread() { public void run() { accept(plain); } }.start();
    }

    String url() {
        return (tls == null ? "http://" : "https://") + host;
    }

    /** The first free of ten ports. */
    private static ServerSocket listen(InetAddress address, int port, Tls tls) throws IOException {
        for (int i = 0; ; i++) {
            try {
                int p = port == 0 ? 0 : port + i;
                if (tls == null) return new ServerSocket(p, 16, address);
                SSLServerSocket s = (SSLServerSocket) tls.context.getServerSocketFactory().createServerSocket(p, 16, address);
                java.util.ArrayList<String> good = new java.util.ArrayList<>();
                for (String v : s.getSupportedProtocols()) if (v.equals("TLSv1.2") || v.equals("TLSv1.3")) good.add(v);
                s.setEnabledProtocols(good.toArray(new String[0]));
                return s;
            } catch (IOException e) {
                if (i >= 9) throw e;
            }
        }
    }

    /** Not the wall clock: changing the date must not prolong or end a session. */
    private static long now() {
        return System.nanoTime() / 1000000;
    }

    private String newCode() {
        String next;
        do next = String.format(java.util.Locale.ROOT, "%06d", random.nextInt(1000000));
        while (next.equals(code));
        return next;
    }

    private void watch() {
        while (!socket.isClosed()) {
            try { Thread.sleep(500); }
            catch (InterruptedException e) { return; }
            if (!socket.isClosed() && now() - seen > idleLimit) {
                stop();
                api.done();
            }
        }
    }

    void stop() {
        token = null;
        try { socket.close(); } catch (IOException ignored) { }
        if (plain != null) try { plain.close(); } catch (IOException ignored) { }
        pool.shutdown();
    }

    private void accept(final ServerSocket socket) {
        while (!socket.isClosed()) {
            try {
                final Socket c = socket.accept();
                pool.execute(new Runnable() {
                    public void run() {
                        try {
                            c.setSoTimeout(15000);
                            serve(c.getInputStream(), c.getOutputStream(), socket == plain);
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

    private void serve(InputStream raw, OutputStream out, boolean welcome) throws Exception {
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
        if (welcome) {
            welcome(out, method, path, head.get("host"));
            return;
        }
        // another site's name pointing at this address, or another site's page posting here
        String origin = head.get("origin");
        if (!host.equals(head.get("host")) || origin != null && !origin.equals("null") && !origin.equals(url())) {
            send(out, "403 Forbidden", "text/plain", new byte[0], "");
            return;
        }
        boolean in_ = token != null && now() - since < TOKEN_LIFE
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
            else if (method.equals("GET") && path.equals("/ok.svg")) ok(out);
            else send(out, "401 Unauthorized", "text/plain", new byte[0], "");
        } else if (method.equals("GET")) {
            if (path.equals("/ok.svg")) {
                ok(out);
                return;
            }
            String name = path.equals("/") ? "index.html" : path.substring(1);
            if (name.matches("index\\.html|app\\.css|chart\\.js|(js|pc)(/[A-Za-z0-9_-]+)+\\.(js|css)")) file(out, name);
            else send(out, "404 Not Found", "text/plain", new byte[0], "");
        } else if (method.equals("POST") && "1".equals(head.get("x-talers"))) {
            active(head.get("x-idle"));
            if (path.equals("/logout")) {
                stop();
                send(out, "200 OK", "application/json", "{\"r\":true}".getBytes("UTF-8"), "");
                api.done();
                return;
            }
            try {
                String result;
                if (path.equals("/api")) {
                    JSONObject q = new JSONObject(new String(body, "UTF-8"));
                    result = api.call(q.getString("m"), q.getJSONArray("a"));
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

    /**
     * The page asks for changes all the time, so a request alone proves nothing: it says how many
     * milliseconds ago its user last did something.
     */
    private void active(String idle) {
        if (idle == null || !idle.matches("\\d{1,12}")) return;
        seen = Math.max(seen, now() - Long.parseLong(idle));
    }

    /** The plain address of an encrypted connection: how to trust the certificate, and the certificate. */
    private void welcome(OutputStream out, String method, String path, String asked) throws IOException {
        boolean get = method.equals("GET") && plainHost.equals(asked);
        // the page tries a picture from the encrypted address: when it loads, the certificate is trusted already
        String csp = "Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src https://"
                + host + "; base-uri 'none'; form-action 'none'; frame-ancestors 'none'\r\n";
        if (get && path.equals("/"))
            send(out, "200 OK", "text/html; charset=utf-8",
                    new String(api.asset("pc/https.html"), "UTF-8").replace("{url}", url()).getBytes("UTF-8"), csp);
        else if (get && path.equals("/pc/https.js")) send(out, "200 OK", "text/javascript; charset=utf-8", api.asset("pc/https.js"), csp);
        else if (get && path.equals("/talers.crt"))
            send(out, "200 OK", "application/x-x509-ca-cert", tls.authority, "Content-Disposition: attachment; filename=\"talers.crt\"\r\n");
        else send(out, get ? "404 Not Found" : "403 Forbidden", "text/plain", new byte[0], "");
    }

    /** A dot for the page above to see that the encrypted address opens. */
    private void ok(OutputStream out) throws IOException {
        send(out, "200 OK", "image/svg+xml", "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1\" height=\"1\"/>".getBytes("UTF-8"), "");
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
            since = seen = now();
            fails = 0;
            code = newCode();
            send(out, "303 See Other", "text/plain", new byte[0],
                    "Location: /\r\nSet-Cookie: talers=" + token + "; HttpOnly; SameSite=Strict; Path=/" + (tls != null ? "; Secure" : "") + "; Max-Age=" + TOKEN_LIFE / 1000 + "\r\n");
            api.loggedIn();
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
                + "Referrer-Policy: no-referrer\r\n" + (extra.contains("Content-Security-Policy") ? "" : "Content-Security-Policy: " + CSP + "\r\n") + extra + "\r\n").getBytes("UTF-8"));
        out.write(body);
        out.flush();
    }
}
