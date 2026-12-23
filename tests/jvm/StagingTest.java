package by.finance.app;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.file.Files;
import java.util.*;

/** Staging generations and uploads against the fake Drive of tests/drive_test.py. */
public class StagingTest {
    static String base;
    static int checks;

    static void ok(boolean cond, String what) {
        if (!cond) throw new AssertionError(what);
        checks++;
    }

    static byte[] b(String s) throws Exception { return s.getBytes("UTF-8"); }

    static String s(byte[] b) throws Exception { return new String(b, "UTF-8"); }

    /** The fake's files (with their data), after optionally changing its behaviour or emptying it. */
    static JSONArray control(String body, boolean reset) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(base + "/__control" + (reset ? "?reset=1" : "")).openConnection();
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        byte[] data = b(body == null ? "" : body);
        c.setFixedLengthStreamingMode(data.length);
        c.getOutputStream().write(data);
        c.getOutputStream().close();
        return new JSONObject(s(Io.readAll(c.getInputStream()))).getJSONArray("files");
    }

    /** Live (not trashed) files on the fake: name to content. */
    static Map<String, String> live() throws Exception {
        Map<String, String> m = new TreeMap<String, String>();
        JSONArray all = control(null, false);
        for (int i = 0; i < all.length(); i++) {
            JSONObject f = all.getJSONObject(i);
            if (!f.getBoolean("trashed") && !f.getString("name").equals("Talers")) m.put(f.getString("name"), f.getString("data"));
        }
        return m;
    }

    static File fresh() throws Exception {
        return Files.createTempDirectory("staging").toFile();
    }

    static final long DAY = 86400000L, T0 = 1765584000000L; // 2025-12-13 00:00 UTC

    public static void main(String[] a) throws Exception {
        base = a[0];
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
        Drive drive = new Drive(base, "tok");

        /* 1. a committed generation: both files, a manifest that matches them */
        File root = fresh();
        Staging st = new Staging(root);
        ok(st.current() == null, "nothing staged yet");
        String g1 = st.commit(b("{\"v\":1}"), b("mm1"), T0);
        Staging.Gen g = st.current();
        ok(g.id.equals(g1) && s(g.read(Staging.JSON)).equals("{\"v\":1}") && s(g.read(Staging.MMBAK)).equals("mm1"), "generation 1");
        JSONObject man = new JSONObject(s(Io.readAll(new FileInputStream(new File(g.dir, Staging.MANIFEST)))));
        ok(man.getInt("format") == 1 && man.getLong("created") == T0
                && man.getJSONObject("files").getJSONObject(Staging.JSON).getInt("size") == 7, "manifest");

        /* 2. writing the .mmbak fails: the previous generation stays current and whole */
        Staging failing = new Staging(root) {
            @Override void write(File f, byte[] bytes) throws IOException {
                if (f.getName().equals(Staging.MMBAK)) throw new IOException("disk full");
                super.write(f, bytes);
            }
        };
        try {
            failing.commit(b("{\"v\":2}"), b("mm2"), T0 + DAY);
            ok(false, "a failed commit must throw");
        } catch (IOException e) {
            ok(e.getMessage().equals("disk full"), "the reason reaches the caller");
        }
        g = st.current();
        ok(g.id.equals(g1) && s(g.read(Staging.MMBAK)).equals("mm1"), "the old .mmbak survives a failed commit");
        ok(!hasPrefix(root, "tmp-"), "no half generation is left");

        /* 3. a generation without .mmbak (none wanted) is a full generation of its own */
        String g2 = st.commit(b("{\"v\":2}"), null, T0 + DAY);
        g = st.current();
        ok(g.id.equals(g2) && !g.has(Staging.MMBAK), "json-only generation");
        ok(new File(root, "gen-" + g1).isDirectory(), "the previous generation is kept");
        String g3 = st.commit(b("{\"v\":3}"), b("mm3"), T0 + 2 * DAY);
        ok(!new File(root, "gen-" + g1).exists() && new File(root, "gen-" + g2).isDirectory(), "only one previous generation is kept");

        /* 4. a damaged current generation is refused, nothing is uploaded */
        control("{\"fail_list\":false,\"bad_md5\":false}", true);
        File json = new File(new File(root, "gen-" + g3), Staging.JSON);
        byte[] good = Io.readAll(new FileInputStream(json));
        Io.write(json, b("{\"v\":X}"));
        try {
            st.upload(drive, 30);
            ok(false, "damaged generation uploaded");
        } catch (IOException e) {
            ok(e.getMessage().contains("does not match"), "damage is reported: " + e.getMessage());
        }
        ok(live().isEmpty(), "nothing reached Drive");
        Io.write(json, good);

        /* 5. upload: both files of the generation, checked by md5 */
        ok(g3.equals(st.upload(drive, 30)), "upload returns the generation");
        Map<String, String> files = live();
        ok(files.get("Talers-2025-12-15.json").equals("{\"v\":3}") && files.get("Talers-2025-12-15.mmbak").equals("mm3"), "uploaded " + files);

        /* 6. Drive reports other bytes: the upload fails and old copies are not trimmed */
        for (int i = 0; i < 3; i++) drive.upload(drive.folder(), "Talers-2025-12-1" + i + ".json", b("old" + i));
        control("{\"bad_md5\":true}", false);
        st.commit(b("{\"v\":4}"), null, T0 + 3 * DAY);
        try {
            st.upload(drive, 1);
            ok(false, "a wrong checksum must fail the upload");
        } catch (IOException e) {
            ok(e.getMessage().contains("different"), "checksum mismatch reported");
        }
        ok(live().containsKey("Talers-2025-12-10.json"), "nothing pruned after a failed upload");
        control("{\"bad_md5\":false}", false);

        /* 7. listing fails after the upload: nothing is trashed */
        control("{\"fail_list\":true}", false);
        try {
            st.upload(drive, 1);
            ok(false, "a failed listing must fail");
        } catch (IOException e) {
            ok(e.getMessage().contains("listing failed"), "listing error reported: " + e.getMessage());
        }
        ok(live().containsKey("Talers-2025-12-10.json"), "nothing pruned after a failed listing");
        control("{\"fail_list\":false}", false);

        /* 8. pruning keeps exactly `keep` days, across pages, never other files */
        for (int n : new int[]{0, 1, 30, 31, 250}) {
            control(null, true);
            String folder = drive.folder();
            Calendar c = Calendar.getInstance();
            c.setTimeInMillis(T0);
            for (int i = 0; i < n; i++) {
                drive.upload(folder, String.format(Locale.US, "Talers-%1$tY-%1$tm-%1$td.json", c), b("d" + i));
                c.add(Calendar.DAY_OF_MONTH, -1);
            }
            drive.upload(folder, "notes.json", b("mine"));
            drive.upload(folder, "Talers-2025-12-13.mmbak", b("mm"));
            ok(drive.list(folder).length() == n + 2, n + ": every page is listed (" + drive.list(folder).length() + ")");
            drive.prune(folder, ".json", 30);
            Map<String, String> left = live();
            int kept = 0;
            for (String name : left.keySet()) if (name.matches("Talers-.*\\.json")) kept++;
            ok(kept == Math.min(n, 30), n + ": kept " + kept);
            ok(left.containsKey("notes.json") && left.containsKey("Talers-2025-12-13.mmbak"), n + ": other files untouched");
            if (n > 0) ok(left.containsKey("Talers-2025-12-13.json"), n + ": the newest stays");
        }

        /* 9. files of versions before generations are adopted, not lost */
        File legacy = fresh();
        Io.write(new File(legacy, "data.json"), b("{\"legacy\":1}"));
        Io.write(new File(legacy, "data.mmbak"), b("legacy-mm"));
        Staging old = new Staging(legacy);
        old.adoptLegacy();
        g = old.current();
        ok(s(g.read(Staging.JSON)).equals("{\"legacy\":1}") && s(g.read(Staging.MMBAK)).equals("legacy-mm"), "legacy copy adopted");
        ok(!new File(legacy, "data.json").exists(), "legacy files moved into the generation");

        /* 10. staging and uploading at the same time: Drive never gets a JSON and an .mmbak of different snapshots */
        control(null, true);
        final File raceRoot = fresh();
        final Staging race = new Staging(raceRoot);
        race.commit(b("0"), b("0"), T0);
        final java.util.concurrent.atomic.AtomicBoolean stop = new java.util.concurrent.atomic.AtomicBoolean();
        final java.util.concurrent.atomic.AtomicInteger uploads = new java.util.concurrent.atomic.AtomicInteger();
        final int[] last = {0};
        final Exception[] failure = {null};
        Thread writer = new Thread() { public void run() {
            try {
                /* at least 200, and on a fast disk until a few uploads have really overlapped */
                for (int i = 1; i <= 200 || (uploads.get() < 3 && i < 100000); i++) {
                    race.commit(b(String.valueOf(i)), b(String.valueOf(i)), T0);
                    last[0] = i;
                }
            } catch (Exception e) { failure[0] = e; }
            stop.set(true);
        } };
        writer.start();
        while (!stop.get() || uploads.get() == 0) {
            race.upload(drive, 30);
            Map<String, String> now = live();
            ok(now.get("Talers-2025-12-13.json").equals(now.get("Talers-2025-12-13.mmbak")), "mixed snapshot " + now);
            uploads.incrementAndGet();
        }
        writer.join();
        ok(failure[0] == null, "staging failed during uploads: " + failure[0]);
        ok(uploads.get() >= 3, "too few overlapping uploads: " + uploads);
        race.upload(drive, 30);
        ok(live().get("Talers-2025-12-13.json").equals(String.valueOf(last[0])), "the last generation is uploaded");
        ok(countPrefix(raceRoot, "gen-") <= 2, "old generations are cleaned up");

        System.out.println(checks + " checks, " + uploads + " uploads during staging");
        System.out.println("staging: ok");
    }

    static boolean hasPrefix(File dir, String p) { return countPrefix(dir, p) > 0; }

    static int countPrefix(File dir, String p) {
        int n = 0;
        for (String f : dir.list()) if (f.startsWith(p)) n++;
        return n;
    }
}
