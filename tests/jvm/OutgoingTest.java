package by.finance.app;

import java.io.File;
import java.util.Arrays;

public class OutgoingTest {
    static void ok(boolean good, String what) {
        if (!good) throw new AssertionError(what);
    }

    public static void main(String[] args) throws Exception {
        File dir = new File(args[0]);
        byte[] copy = "{\"tx\":[]}".getBytes("UTF-8");
        Outgoing.keep(dir, copy);
        ok(Arrays.equals(Io.readAll(Outgoing.take(dir)), copy), "what was kept is what is written");
        Outgoing.drop(dir);
        try {
            Outgoing.take(dir);
            ok(false, "a lost file is an error, not an empty one");
        } catch (java.io.IOException expected) { }
        ok(Outgoing.failed("ru").startsWith("Файл"), "the message");
    }
}
