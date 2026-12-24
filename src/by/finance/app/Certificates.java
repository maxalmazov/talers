package by.finance.app;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.net.InetAddress;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.security.spec.ECGenParameterSpec;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;

/**
 * Certificates for the connection of a computer. No public authority certifies an address of a home
 * network, so the phone has a small authority of its own. The user installs its certificate on the
 * computer once; every connection then gets a fresh server certificate for the address of the day.
 * The authority is limited by its certificate to private network addresses (name constraints), so it
 * is of no use against real sites. Neither Java nor Android can write certificates: the few structures
 * needed are encoded here (DER, RFC 5280). Plain Java, tested without a phone.
 */
final class Certificates {
    /** Signs with the authority's key, SHA256withECDSA; on the phone the key never leaves its keystore. */
    interface Signer { byte[] sign(byte[] data) throws Exception; }

    private static final long DAY = 24 * 3600 * 1000L;
    private static final byte[] TRUE = {1, 1, (byte) 0xff};

    private Certificates() { }

    static X509Certificate authority(PublicKey key, String name, long now, Signer signer) throws Exception {
        byte[] nets = join(net(10, 0, 0, 0, 255, 0, 0, 0), net(172, 16, 0, 0, 255, 240, 0, 0), net(192, 168, 0, 0, 255, 255, 0, 0));
        // no names at all: an empty DNS name stands for every one
        byte[] names = tlv(0x30, tlv(0x82, new byte[0]));
        byte[] ext = join(
                extension("2.5.29.19", true, tlv(0x30, join(TRUE, tlv(2, new byte[]{0})))),
                extension("2.5.29.15", true, new byte[]{3, 2, 2, 4}),                            // keyCertSign
                extension("2.5.29.37", false, tlv(0x30, oid("1.3.6.1.5.5.7.3.1"))),              // servers only
                extension("2.5.29.30", true, tlv(0x30, join(tlv(0xa0, nets), tlv(0xa1, names)))),
                extension("2.5.29.14", false, tlv(4, keyId(key))));
        return make(key, name, name, now - DAY, now + 3650 * DAY, ext, signer);
    }

    static X509Certificate server(PublicKey key, InetAddress address, X509Certificate authority, String name, long now, Signer signer)
            throws Exception {
        byte[] ext = join(
                extension("2.5.29.15", true, new byte[]{3, 2, 7, (byte) 0x80}),                  // digitalSignature
                extension("2.5.29.37", false, tlv(0x30, oid("1.3.6.1.5.5.7.3.1"))),
                extension("2.5.29.17", false, tlv(0x30, tlv(0x87, address.getAddress()))),
                extension("2.5.29.35", false, tlv(0x30, tlv(0x80, keyId(authority.getPublicKey())))));
        return make(key, "Talers", name, now - DAY, now + 90 * DAY, ext, signer);
    }

    /** A new key and certificate for this address, ready for a server. */
    static SSLContext context(InetAddress address, X509Certificate authority, String name, Signer signer) throws Exception {
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair pair = g.generateKeyPair();
        X509Certificate mine = server(pair.getPublic(), address, authority, name, System.currentTimeMillis(), signer);
        KeyStore store = KeyStore.getInstance(KeyStore.getDefaultType());
        char[] none = new char[0];
        store.load(null, none);
        store.setKeyEntry("talers", pair.getPrivate(), none, new Certificate[]{mine, authority});
        KeyManagerFactory keys = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        keys.init(store, none);
        SSLContext context = SSLContext.getInstance("TLS");
        context.init(keys.getKeyManagers(), null, null);
        return context;
    }

    /** The fingerprint as systems show it: AB:CD:… */
    static String fingerprint(X509Certificate c, String algorithm) throws Exception {
        StringBuilder s = new StringBuilder();
        for (byte b : MessageDigest.getInstance(algorithm).digest(c.getEncoded()))
            s.append(s.length() > 0 ? ":" : "").append(String.format(Locale.ROOT, "%02X", b & 255));
        return s.toString();
    }

    static X509Certificate parse(byte[] der) throws Exception {
        return (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(der));
    }

    private static X509Certificate make(PublicKey key, String subject, String issuer, long from, long to, byte[] extensions, Signer signer)
            throws Exception {
        byte[] algorithm = tlv(0x30, oid("1.2.840.10045.4.3.2"));                                // ecdsa-with-SHA256
        byte[] serial = new byte[16];
        new SecureRandom().nextBytes(serial);
        serial[0] = (byte) (serial[0] & 0x7f | 0x40);                                            // positive, fixed length
        byte[] body = tlv(0x30, join(
                tlv(0xa0, new byte[]{2, 1, 2}),
                tlv(2, new BigInteger(serial).toByteArray()),
                algorithm, name(issuer), tlv(0x30, join(time(from), time(to))), name(subject),
                key.getEncoded(), tlv(0xa3, tlv(0x30, extensions))));
        return parse(tlv(0x30, join(body, algorithm, tlv(3, join(new byte[]{0}, signer.sign(body))))));
    }

    private static byte[] net(int... b) throws Exception {
        byte[] a = new byte[8];
        for (int i = 0; i < 8; i++) a[i] = (byte) b[i];
        return tlv(0x30, tlv(0x87, a));
    }

    private static byte[] keyId(PublicKey key) throws Exception {
        return MessageDigest.getInstance("SHA-1").digest(key.getEncoded());
    }

    private static byte[] extension(String id, boolean critical, byte[] value) throws Exception {
        return tlv(0x30, join(oid(id), critical ? TRUE : new byte[0], tlv(4, value)));
    }

    private static byte[] name(String cn) throws Exception {
        return tlv(0x30, tlv(0x31, tlv(0x30, join(oid("2.5.4.3"), tlv(12, cn.getBytes("UTF-8"))))));
    }

    /** Two-digit years up to 2049, four digits after, as the standard asks. */
    private static byte[] time(long t) throws Exception {
        boolean late = t >= 2524608000000L;
        SimpleDateFormat f = new SimpleDateFormat(late ? "yyyyMMddHHmmss'Z'" : "yyMMddHHmmss'Z'", Locale.ROOT);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return tlv(late ? 0x18 : 0x17, f.format(new Date(t)).getBytes("US-ASCII"));
    }

    private static byte[] oid(String s) throws Exception {
        String[] p = s.split("\\.");
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        o.write(Integer.parseInt(p[0]) * 40 + Integer.parseInt(p[1]));
        for (int i = 2; i < p.length; i++) {
            int v = Integer.parseInt(p[i]);
            for (int shift = 28; shift > 0; shift -= 7) if (v >> shift != 0) o.write(v >> shift & 127 | 128);
            o.write(v & 127);
        }
        return tlv(6, o.toByteArray());
    }

    private static byte[] tlv(int tag, byte[] value) throws Exception {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        o.write(tag);
        if (value.length < 128) o.write(value.length);
        else if (value.length < 256) { o.write(0x81); o.write(value.length); }
        else { o.write(0x82); o.write(value.length >> 8); o.write(value.length); }
        o.write(value);
        return o.toByteArray();
    }

    private static byte[] join(byte[]... parts) throws Exception {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        for (byte[] p : parts) o.write(p);
        return o.toByteArray();
    }
}
