package by.finance.app;

import java.io.*;
import java.util.Arrays;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

public class PhotoArchiveTest {
    static void ok(boolean good, String what) {
        if (!good) throw new AssertionError(what);
    }

    static byte[] bytes(File f) throws IOException {
        return Io.readAll(new FileInputStream(f));
    }

    public static void main(String[] args) throws Exception {
        File root = new File(args[0]), from = new File(root, "a"), to = new File(root, "b"), zip = new File(root, "photos.zip");
        from.mkdirs();
        to.mkdirs();
        Io.write(new File(from, "one.jpg"), new byte[]{1, 2, 3});
        Io.write(new File(from, "two.jpg"), new byte[]{4});
        PhotoArchive.write(from, zip);
        Io.write(new File(to, "two.jpg"), new byte[]{9});
        ok(PhotoArchive.read(new FileInputStream(zip), to) == 1, "one was missing");
        ok(Arrays.equals(bytes(new File(to, "one.jpg")), new byte[]{1, 2, 3}), "it came back");
        ok(Arrays.equals(bytes(new File(to, "two.jpg")), new byte[]{9}), "a photo on the phone stays as it is");

        ZipOutputStream bad = new ZipOutputStream(new FileOutputStream(zip));
        bad.putNextEntry(new ZipEntry("../out.jpg"));
        bad.write(1);
        bad.close();
        try {
            PhotoArchive.read(new FileInputStream(zip), to);
            ok(false, "a file with no photos is refused");
        } catch (IOException expected) { }
        ok(!new File(root, "out.jpg").exists(), "nothing is written outside the folder");
    }
}
