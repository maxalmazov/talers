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
    }
    private static WebServer now;
    /** Starts the server (port 0: any free one); returns the address and the code. */
    public static String start(final Api api, InetAddress at, int port) throws Exception {
        now = new WebServer(new WebServer.Api() {
            public byte[] asset(String p) { return api.asset(p); }
            public String call(String m, JSONArray a) throws Exception { return api.call(m, a); }
            public String upload(String k, byte[] b) throws Exception { return api.upload(k, b); }
            public void tooManyTries() { api.tooManyTries(); }
        }, at, port);
        return now.host + " " + now.code;
    }
    public static void stop() { now.stop(); }
}
