package by.finance.app;

import org.json.JSONException;
import org.json.JSONObject;
import java.io.*;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.*;

/**
 * Backup generations waiting for upload, in one folder (files/cloud on the phone):
 *
 *   gen-ID/data.json, gen-ID/data.mmbak (when part of it), gen-ID/manifest.json
 *   current        the ID of the newest complete generation
 *
 * A generation is written into tmp-ID, read back and checked against its manifest, renamed to
 * gen-ID and only then named in `current`. So the JSON and the .mmbak always come from the same
 * snapshot, and a failure at any step leaves the previous generation current and untouched.
 * Committed generations never change. An upload pins the generation it reads, and clean-up skips
 * pinned ones, so staging and uploading can overlap without the network call holding a lock.
 *
 * Plain Java (no Android classes), so tests/drive_test.py runs it against a fake Drive.
 */
class Staging {
    static final int FORMAT = 1;
    static final String JSON = "data.json", MMBAK = "data.mmbak", MANIFEST = "manifest.json";
    private static final Object LOCK = new Object();
    /** "folder/ID" of generations an upload is reading. */
    private static final Set<String> pinned = new HashSet<String>();
    private static final SecureRandom random = new SecureRandom();

    private final File root;

    Staging(File root) {
        this.root = root;
    }

    /** A committed, checked generation. */
    static final class Gen {
        final String id;
        final long created;
        final File dir;
        final JSONObject files;

        Gen(String id, long created, File dir, JSONObject files) {
            this.id = id;
            this.created = created;
            this.dir = dir;
            this.files = files;
        }

        boolean has(String name) {
            return files.has(name);
        }

        /** The file's bytes, checked against the manifest once more. */
        byte[] read(String name) throws IOException {
            byte[] bytes = Io.readAll(new FileInputStream(new File(dir, name)));
            check(name, bytes, files);
            return bytes;
        }

        String day() {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            return f.format(new Date(created));
        }
    }

    static String hex(String algorithm, byte[] bytes) {
        try {
            StringBuilder s = new StringBuilder();
            for (byte b : MessageDigest.getInstance(algorithm).digest(bytes)) s.append(String.format("%02x", b));
            return s.toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void check(String name, byte[] bytes, JSONObject files) throws IOException {
        JSONObject f = files.optJSONObject(name);
        if (f == null) throw new IOException("backup: " + name + " is not in the manifest");
        if (f.optLong("size", -1) != bytes.length || !hex("SHA-256", bytes).equals(f.optString("sha256")))
            throw new IOException("backup: " + name + " does not match its manifest");
    }

    /**
     * Makes a new generation current. mmbak == null means the generation has no .mmbak (none is
     * wanted); a failure to build one must be reported by the caller instead of calling this.
     * Throws on any failure; the previous generation then stays current.
     */
    String commit(byte[] json, byte[] mmbak, long now) throws IOException {
        if (json == null || json.length == 0) throw new IOException("backup: empty data");
        synchronized (LOCK) {
            if (!root.isDirectory() && !root.mkdirs()) throw new IOException("backup: no folder");
            String id = String.format(Locale.US, "%013d-%08x", now, random.nextInt());
            File tmp = new File(root, "tmp-" + id), gen = new File(root, "gen-" + id);
            try {
                if (!tmp.mkdir()) throw new IOException("backup: cannot create " + tmp.getName());
                JSONObject files = new JSONObject();
                put(tmp, files, JSON, json);
                if (mmbak != null) put(tmp, files, MMBAK, mmbak);
                JSONObject manifest = new JSONObject().put("id", id).put("created", now).put("format", FORMAT).put("files", files);
                write(new File(tmp, MANIFEST), manifest.toString().getBytes("UTF-8"));
                load(tmp, id); // read everything back before it can become current
                if (!tmp.renameTo(gen)) throw new IOException("backup: cannot commit " + id);
                Io.replaceOrThrow(new File(root, "current"), id.getBytes("UTF-8"));
            } catch (JSONException e) {
                throw new IOException("backup: " + e.getMessage());
            } finally {
                if (tmp.exists()) delete(tmp);
            }
            cleanUp(id);
            return id;
        }
    }

    /** Writing one file of a generation; tests replace it to make a step fail. */
    void write(File f, byte[] bytes) throws IOException {
        Io.write(f, bytes);
    }

    private void put(File dir, JSONObject files, String name, byte[] bytes) throws IOException, JSONException {
        write(new File(dir, name), bytes);
        files.put(name, new JSONObject().put("size", bytes.length).put("sha256", hex("SHA-256", bytes)));
    }

    private static Gen load(File dir, String id) throws IOException {
        try {
            JSONObject m = new JSONObject(new String(Io.readAll(new FileInputStream(new File(dir, MANIFEST))), "UTF-8"));
            if (!id.equals(m.getString("id")) || m.getInt("format") != FORMAT) throw new IOException("backup: manifest of " + id);
            JSONObject files = m.getJSONObject("files");
            if (!files.has(JSON)) throw new IOException("backup: " + id + " has no data");
            Iterator<String> names = files.keys();
            while (names.hasNext()) {
                String name = names.next();
                check(name, Io.readAll(new FileInputStream(new File(dir, name))), files);
            }
            return new Gen(id, m.getLong("created"), dir, files);
        } catch (JSONException e) {
            throw new IOException("backup: manifest of " + id + ": " + e.getMessage());
        }
    }

    /** The newest complete generation, or null when there is none. Throws if it is damaged. */
    Gen current() throws IOException {
        synchronized (LOCK) {
            File f = new File(root, "current");
            if (!f.exists()) return null;
            String id = new String(Io.readAll(new FileInputStream(f)), "UTF-8").trim();
            if (!id.matches("\\d{13}-[0-9a-f]{8}")) throw new IOException("backup: current " + id);
            return load(new File(root, "gen-" + id), id);
        }
    }

    /** The current generation, kept from clean-up until release(); null when there is none. */
    Gen pin() throws IOException {
        synchronized (LOCK) {
            Gen g = current();
            if (g != null) pinned.add(root.getPath() + "/" + g.id);
            return g;
        }
    }

    /** Ends a pin; a generation that staging kept only for this upload goes now. */
    void release(Gen g) {
        if (g == null) return;
        synchronized (LOCK) {
            pinned.remove(root.getPath() + "/" + g.id);
            try {
                File f = new File(root, "current");
                if (f.exists()) cleanUp(new String(Io.readAll(new FileInputStream(f)), "UTF-8").trim());
            } catch (IOException ignored) {
                // clean-up is retried by the next commit
            }
        }
    }

    /** Keeps the current generation and the one before it; drops the rest unless an upload reads them. */
    private void cleanUp(String current) {
        File[] all = root.listFiles();
        if (all == null) return;
        List<String> gens = new ArrayList<String>();
        for (File f : all) {
            if (f.getName().startsWith("gen-")) gens.add(f.getName().substring(4));
            else if (f.getName().startsWith("tmp-")) delete(f); // left by a crash; never current
        }
        Collections.sort(gens, Collections.reverseOrder());
        boolean previousKept = false;
        for (String id : gens) {
            if (id.equals(current) || pinned.contains(root.getPath() + "/" + id)) continue;
            if (!previousKept && id.compareTo(current) < 0) {
                previousKept = true;
                continue;
            }
            delete(new File(root, "gen-" + id));
        }
    }

    /**
     * Files staged by versions before generations (data.json, data.mmbak in the folder itself)
     * become the first generation, so an update does not lose a copy that was waiting.
     */
    void adoptLegacy() throws IOException {
        synchronized (LOCK) {
            File json = new File(root, JSON), mm = new File(root, MMBAK);
            if (!json.exists()) return;
            if (!new File(root, "current").exists()) {
                byte[] mmbak = mm.exists() ? Io.readAll(new FileInputStream(mm)) : null;
                commit(Io.readAll(new FileInputStream(json)), mmbak, json.lastModified());
            }
            json.delete();
            mm.delete();
        }
    }

    /** Everything staged goes (disconnecting, reset). */
    void dropAll() {
        synchronized (LOCK) {
            File[] all = root.listFiles();
            if (all != null) for (File f : all) delete(f);
        }
    }

    private static void delete(File f) {
        File[] inside = f.listFiles();
        if (inside != null) for (File x : inside) delete(x);
        f.delete();
    }

    /**
     * Uploads the current generation and checks that Drive holds exactly these bytes; only then
     * trims old copies, and never below `keep`. Returns the uploaded generation's ID, or null when
     * nothing is staged.
     */
    String upload(Drive drive, int keep) throws Exception {
        Gen g = pin();
        if (g == null) return null;
        try {
            String folder = drive.folder(), base = "Talers-" + g.day();
            put(drive, folder, base + ".json", g.read(JSON));
            if (g.has(MMBAK)) put(drive, folder, base + ".mmbak", g.read(MMBAK));
            drive.prune(folder, ".json", keep);
            if (g.has(MMBAK)) drive.prune(folder, ".mmbak", keep);
            return g.id;
        } finally {
            release(g);
        }
    }

    private static void put(Drive drive, String folder, String name, byte[] bytes) throws Exception {
        JSONObject meta = drive.upload(folder, name, bytes);
        String md5 = meta.optString("md5Checksum", "");
        long size = meta.has("size") ? Long.parseLong(meta.getString("size")) : -1;
        if (md5.length() == 0 && size < 0) throw new IOException("Drive did not confirm " + name);
        if ((md5.length() > 0 && !md5.equals(hex("MD5", bytes))) || (size >= 0 && size != bytes.length))
            throw new IOException("Drive holds a different " + name);
    }
}
