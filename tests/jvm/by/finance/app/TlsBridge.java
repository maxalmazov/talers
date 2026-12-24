package by.finance.app;
import java.net.InetAddress;
import java.nio.file.*;
public class TlsBridge {
    /** Starts over HTTPS; next to the database leaves certificates signed for addresses that must be refused. */
    public static String start(PcAccess.Api api, String address) throws Exception {
        String[] p = address.split(",");
        InetAddress at = InetAddress.getByName(p[0]);
        WebServer.Tls tls = TlsAccess.make(at);
        Files.write(Paths.get(p[1], "forged-public.der"), TlsAccess.forged("8.8.8.8"));
        Files.write(Paths.get(p[1], "forged-home.der"), TlsAccess.forged("192.168.1.20"));
        return PcAccess.startTls(api, at, 0, 0, tls);
    }
}
