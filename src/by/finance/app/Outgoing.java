package by.finance.app;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;

/**
 * The file being saved, kept on disk while the system asks where to put it: the screen, and with it
 * everything held in memory, may be built anew meanwhile. Plain Java, tested without a phone.
 */
final class Outgoing {
    static File file(File dir) {
        return new File(dir, "outgoing");
    }

    static void keep(File dir, byte[] bytes) throws IOException {
        Io.write(file(dir), bytes);
    }

    /** What was kept; fails when it is not there any more (the system may clear the cache). */
    static InputStream take(File dir) throws IOException {
        if (file(dir).length() == 0) throw new IOException("the file to save is gone");
        return new FileInputStream(file(dir));
    }

    static void drop(File dir) {
        file(dir).delete();
    }

    static String failed(String lang) {
        if ("en".equals(lang)) return "The file was not saved. Save it once more.";
        if ("be".equals(lang)) return "Файл не захаваны. Захавайце яго яшчэ раз.";
        return "Файл не сохранён. Сохраните его ещё раз.";
    }
}
