package by.finance.app;

import java.io.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/**
 * Receipt photos as one file of their own (a zip): copies of the records name photos, they do not
 * hold them. Plain Java, tested without a phone.
 */
final class PhotoArchive {
    /** The only names photos have; anything else in a file is left where it is. */
    private static final String NAME = "[A-Za-z0-9-]+\\.jpg";
    private static final int ONE_MAX = 20 * 1024 * 1024;

    static void write(File dir, File to) throws IOException {
        ZipOutputStream zip = new ZipOutputStream(new BufferedOutputStream(new FileOutputStream(to)));
        try {
            File[] files = dir.listFiles();
            if (files != null) for (File f : files) {
                if (!f.getName().matches(NAME)) continue;
                zip.putNextEntry(new ZipEntry(f.getName()));
                InputStream in = new FileInputStream(f);
                try { copy(in, zip, ONE_MAX); }
                finally { in.close(); }
                zip.closeEntry();
            }
        } finally {
            zip.close();
        }
    }

    /**
     * Puts back the photos that are not there; those that are stay as they are. Returns how many
     * were added; fails on a file without a single photo in it.
     */
    static int read(InputStream from, File dir) throws IOException {
        ZipInputStream zip = new ZipInputStream(new BufferedInputStream(from));
        int seen = 0, added = 0;
        try {
            for (ZipEntry e; (e = zip.getNextEntry()) != null; ) {
                if (!e.getName().matches(NAME)) continue;
                seen++;
                File file = new File(dir, e.getName());
                if (file.exists()) continue;
                File part = new File(dir, e.getName() + ".part");
                try {
                    OutputStream o = new FileOutputStream(part);
                    try { copy(zip, o, ONE_MAX); }
                    finally { o.close(); }
                    if (!part.renameTo(file)) throw new IOException("cannot keep " + e.getName());
                    added++;
                } finally {
                    part.delete();
                }
            }
        } finally {
            zip.close();
        }
        if (seen == 0) throw new IOException("no photos in the file");
        return added;
    }

    static void copy(InputStream in, OutputStream out, long max) throws IOException {
        byte[] buf = new byte[65536];
        long all = 0;
        for (int n; (n = in.read(buf)) > 0; ) {
            if ((all += n) > max) throw new IOException("too big");
            out.write(buf, 0, n);
        }
    }
}
