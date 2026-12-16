package by.finance.app;

import java.io.*;

final class Io {
    static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return out.toByteArray();
    }

    static void write(File f, byte[] bytes) throws IOException {
        FileOutputStream o = new FileOutputStream(f);
        o.write(bytes);
        o.getFD().sync();
        o.close();
    }

    /** Writes next to the target first, so a crash never leaves half a file. */
    static boolean replace(File target, byte[] bytes) {
        try {
            File tmp = new File(target.getPath() + ".tmp");
            write(tmp, bytes);
            return tmp.renameTo(target);
        } catch (IOException e) {
            return false;
        }
    }
}
