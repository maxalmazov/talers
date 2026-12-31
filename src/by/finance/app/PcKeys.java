package by.finance.app;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.File;
import java.io.FileInputStream;
import java.net.InetAddress;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import java.security.cert.X509Certificate;
import java.security.spec.ECGenParameterSpec;
import java.util.Arrays;

/**
 * The phone's own certificate authority for a computer (Certificates). Its key is made in Android's
 * keystore and cannot be taken out of the phone; its certificate is a file left out of backups, like
 * the key. When one of them is missing both are made anew and the computer has to be told again.
 */
final class PcKeys {
    private static final String STORE = "AndroidKeyStore", ALIAS = "talers-pc-authority";

    private PcKeys() { }

    /** A full reset: the computer's trust in the old certificate is worth nothing afterwards. */
    static void forget(Context c) {
        new File(c.getNoBackupFilesDir(), "pc-authority.crt").delete();
        try {
            KeyStore keys = KeyStore.getInstance(STORE);
            keys.load(null);
            keys.deleteEntry(ALIAS);
        } catch (Exception ignored) {
            // no keystore or no key: there is nothing to destroy
        }
    }

    static WebServer.Tls make(Context c, InetAddress address) throws Exception {
        KeyStore keys = KeyStore.getInstance(STORE);
        keys.load(null);
        File file = new File(c.getNoBackupFilesDir(), "pc-authority.crt");
        X509Certificate authority = null;
        if (keys.containsAlias(ALIAS) && file.isFile()) {
            try (FileInputStream in = new FileInputStream(file)) {
                X509Certificate old = Certificates.parse(Io.readAll(in));
                if (Arrays.equals(old.getPublicKey().getEncoded(), keys.getCertificate(ALIAS).getPublicKey().getEncoded())
                        && old.getNotAfter().getTime() > System.currentTimeMillis() + 90 * 24 * 3600 * 1000L) authority = old;
            } catch (Exception damaged) {
                // made again below
            }
        }
        if (authority == null) {
            KeyPairGenerator g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, STORE);
            g.initialize(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
                    .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1")).setDigests(KeyProperties.DIGEST_SHA256).build());
            PublicKey key = g.generateKeyPair().getPublic();
            byte[] id = java.security.MessageDigest.getInstance("SHA-256").digest(key.getEncoded());
            String name = String.format(java.util.Locale.ROOT, "Talers phone %02X%02X", id[0] & 255, id[1] & 255);
            authority = Certificates.authority(key, name, System.currentTimeMillis(), signer(keys));
            Io.write(file, authority.getEncoded());
        }
        String issuer = authority.getSubjectX500Principal().getName().replaceFirst("^CN=", "");
        return new WebServer.Tls(Certificates.context(address, authority, issuer, signer(keys)), authority.getEncoded(),
                Certificates.fingerprint(authority, "SHA-1"), Certificates.fingerprint(authority, "SHA-256"));
    }

    private static Certificates.Signer signer(final KeyStore keys) {
        return new Certificates.Signer() {
            public byte[] sign(byte[] data) throws Exception {
                Signature s = Signature.getInstance("SHA256withECDSA");
                s.initSign((PrivateKey) keys.getKey(ALIAS, null));
                s.update(data);
                return s.sign();
            }
        };
    }
}
