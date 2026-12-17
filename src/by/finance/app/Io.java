package by.finance.app;

import java.io.*;

final class Io {
    /** Reads to the end and always closes the stream. */
    static byte[] readAll(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toByteArray();
        } finally {
            in.close();
        }
    }

    /** Writes and syncs to the disk; the file is closed even when writing fails. */
    static void write(File f, byte[] bytes) throws IOException {
        FileOutputStream o = new FileOutputStream(f);
        try {
            o.write(bytes);
            o.getFD().sync();
        } finally {
            o.close();
        }
    }

    /** Writes next to the target first, so a crash never leaves half a file. */
    static void replaceOrThrow(File target, byte[] bytes) throws IOException {
        File tmp = new File(target.getPath() + ".tmp");
        try {
            write(tmp, bytes);
        } catch (IOException e) {
            tmp.delete();
            throw e;
        }
        if (!tmp.renameTo(target)) {
            tmp.delete();
            throw new IOException("cannot replace " + target.getName());
        }
    }

    /** As replaceOrThrow, for callers that report a failure themselves: false when it failed. */
    static boolean replace(File target, byte[] bytes) {
        try {
            replaceOrThrow(target, bytes);
            return true;
        } catch (IOException e) {
            return false;
        }
    }
}
