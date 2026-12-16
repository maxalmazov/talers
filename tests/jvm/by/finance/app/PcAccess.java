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
    public static String start(final Api api, InetAddress at) throws Exception {
        WebServer s = new WebServer(new WebServer.Api() {
            public byte[] asset(String p) { return api.asset(p); }
            public String call(String m, JSONArray a) throws Exception { return api.call(m, a); }
            public String upload(String k, byte[] b) throws Exception { return api.upload(k, b); }
            public void tooManyTries() { api.tooManyTries(); }
        }, at, 0);
        return s.host + " " + s.code;
    }
}
