package by.finance.app;
import java.net.InetAddress;
import java.security.*;
import java.security.cert.X509Certificate;
import java.security.spec.ECGenParameterSpec;
import java.util.Locale;
/** What PcKeys does on the phone, with an ordinary key instead of one in Android's keystore. */
public class TlsAccess {
    private static X509Certificate authority;
    private static KeyPair pair;
    private static final Certificates.Signer signer = new Certificates.Signer() {
        public byte[] sign(byte[] data) throws Exception {
            Signature s = Signature.getInstance("SHA256withECDSA");
            s.initSign(pair.getPrivate());
            s.update(data);
            return s.sign();
        }
    };
    static WebServer.Tls make(InetAddress at) throws Exception {
        if (pair == null) {
            KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
            g.initialize(new ECGenParameterSpec("secp256r1"));
            pair = g.generateKeyPair();
            authority = Certificates.authority(pair.getPublic(), "Talers phone TEST", System.currentTimeMillis(), signer);
        }
        return new WebServer.Tls(Certificates.context(at, authority, "Talers phone TEST", signer), authority.getEncoded(),
                Certificates.fingerprint(authority, "SHA-1"), Certificates.fingerprint(authority, "SHA-256"));
    }
    /** A server certificate the authority signs for any address, to see that computers refuse it. */
    public static byte[] forged(String address) throws Exception {
        return Certificates.server(pair.getPublic(), InetAddress.getByName(address), authority, "Talers phone TEST", System.currentTimeMillis(), signer).getEncoded();
    }
}
