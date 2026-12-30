package by.finance.app;

import java.io.*;

final class Io {
    /** The most a file to be imported may weigh; the computer's uploads have the same limit. */
    static final int IMPORT_MAX = 40 * 1024 * 1024;

    /** Reads to the end and always closes the stream. */
    static byte[] readAll(InputStream in) throws IOException {
        return readAll(in, Integer.MAX_VALUE);
    }

    static final class TooBig extends IOException {
        TooBig() { super("> " + IMPORT_MAX / 1024 / 1024 + " MB"); }
    }

    /** The same, giving up as soon as there is more than `max`, before it all sits in memory. */
    static byte[] readAll(InputStream in, int max) throws IOException {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) {
                if (n > max - out.size()) throw new TooBig();
                out.write(buf, 0, n);
            }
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
