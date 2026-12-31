package by.finance.app;
import java.net.InetAddress;
import org.json.JSONArray;
/** Opens the package-private WebServer to the test harness. */
public class PcAccess {
    public interface Api {
        byte[] asset(String p);
        String call(String m, JSONArray a) throws Exception;
        String upload(String kind, byte[] bytes) throws Exception;
        void tooManyTries();
        String lang();
        void loggedIn();
        void done();
    }
    private static WebServer now;
    /** Starts the server (port 0: any free one); returns the address and the code. */
    public static String start(final Api api, InetAddress at, int port) throws Exception {
        now = new WebServer(wrap(api), at, port);
        return now.host + " " + now.code;
    }
    /** Over HTTPS: the address, the code, the plain address and the fingerprints. */
    static String startTls(Api api, InetAddress at, int port, int securePort, WebServer.Tls tls) throws Exception {
        now = new WebServer(wrap(api), at, port, securePort, tls);
        return now.host + " " + now.code + " " + now.plainHost + " " + now.tls.sha1 + " " + now.tls.sha256;
    }
    private static WebServer.Api wrap(final Api api) {
        return new WebServer.Api() {
            public byte[] asset(String p) { return api.asset(p); }
            public String call(String m, JSONArray a) throws Exception { return api.call(m, a); }
            public String upload(String k, byte[] b) throws Exception { return api.upload(k, b); }
            public void tooManyTries() { api.tooManyTries(); }
            public String lang() { return api.lang(); }
            public void loggedIn() { api.loggedIn(); }
            public void done() { api.done(); }
        };
    }
    public static void stop() { now.stop(); }
    /** The code the phone shows at the moment. */
    public static String code() { return now.code; }
    public static void idleLimit(long ms) { now.idleLimit = ms; }
    public static void slow(long ms) { now.slow = ms; }
}
