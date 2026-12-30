package by.finance.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.*;

/**
 * The few Google Drive calls the backup needs. With the drive.file permission Google shows the app
 * only what it created itself, so everything here stays inside its own "Talers" folder.
 * Plain Java, so tests/drive_test.py runs it against a fake server.
 */
final class Drive {
    static final class Unauthorized extends IOException {
        Unauthorized() { super("401"); }
    }

    static final String FOLDER = "Talers";
    private static final String FIELDS = "id,name,size,md5Checksum";
    private static final int PAGE = 200, MAX_PAGES = 1000;
    private static final String FOLDER_TYPE = "application/vnd.google-apps.folder";

    private final String base, token;

    Drive(String base, String token) {
        this.base = base;
        this.token = token;
    }

    private byte[] call(String method, String path, String type, byte[] body) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(base + path).openConnection();
        try {
            c.setConnectTimeout(30000);
            c.setReadTimeout(120000);
            c.setRequestProperty("Authorization", "Bearer " + token);
            if (method.equals("PATCH")) {
                c.setRequestMethod("POST");
                c.setRequestProperty("X-HTTP-Method-Override", "PATCH");
            } else {
                c.setRequestMethod(method);
            }
            if (body != null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", type);
                c.setFixedLengthStreamingMode(body.length);
                OutputStream o = c.getOutputStream();
                try {
                    o.write(body);
                } finally {
                    o.close();
                }
            }
            int status = c.getResponseCode();
            if (status == 401) throw new Unauthorized();
            if (status >= 300) throw new IOException(status + " " + errorText(c));
            return Io.readAll(c.getInputStream(), Io.IMPORT_MAX);
        } finally {
            c.disconnect();
        }
    }

    /** Google's message from an error response, or the start of the body. */
    private static String errorText(HttpURLConnection c) {
        try {
            InputStream err = c.getErrorStream();
            if (err == null) return "";
            String text = new String(Io.readAll(err), "UTF-8");
            try {
                return new JSONObject(text).getJSONObject("error").getString("message");
            } catch (JSONException e) {
                return text.length() > 200 ? text.substring(0, 200) : text;
            }
        } catch (IOException e) {
            return "";
        }
    }

    private JSONObject json(String method, String path, String type, byte[] body) throws IOException, JSONException {
        return new JSONObject(new String(call(method, path, type, body), "UTF-8"));
    }

    /** Every page of a search, newest name first, each file once. */
    private JSONArray query(String q) throws IOException, JSONException {
        List<JSONObject> all = new ArrayList<JSONObject>();
        Set<String> ids = new HashSet<String>(), tokens = new HashSet<String>();
        String token = "";
        for (int page = 0; ; page++) {
            if (page >= MAX_PAGES) throw new IOException("Drive: too many pages");
            JSONObject res = json("GET", "/drive/v3/files?pageSize=" + PAGE + "&orderBy=name%20desc"
                    + "&fields=nextPageToken,files(id,name,size,md5Checksum)&q=" + URLEncoder.encode(q, "UTF-8")
                    + (token.length() > 0 ? "&pageToken=" + URLEncoder.encode(token, "UTF-8") : ""), null, null);
            JSONArray files = res.getJSONArray("files");
            for (int i = 0; i < files.length(); i++) {
                JSONObject f = files.getJSONObject(i);
                if (ids.add(f.getString("id"))) all.add(f);
            }
            token = res.optString("nextPageToken", "");
            if (token.length() == 0) break;
            if (!tokens.add(token)) throw new IOException("Drive: the same page twice");
        }
        Collections.sort(all, new Comparator<JSONObject>() {
            public int compare(JSONObject a, JSONObject b) { return b.optString("name").compareTo(a.optString("name")); }
        });
        JSONArray out = new JSONArray();
        for (JSONObject f : all) out.put(f);
        return out;
    }

    /** The app's folder, created on first use. */
    String folder() throws IOException, JSONException {
        JSONArray found = query("name='" + FOLDER + "' and mimeType='" + FOLDER_TYPE + "' and trashed=false");
        if (found.length() > 0) return found.getJSONObject(0).getString("id");
        byte[] meta = new JSONObject().put("name", FOLDER).put("mimeType", FOLDER_TYPE).toString().getBytes("UTF-8");
        return json("POST", "/drive/v3/files", "application/json; charset=UTF-8", meta).getString("id");
    }

    /** Files of the folder, newest name first. */
    JSONArray list(String folder) throws IOException, JSONException {
        return query("'" + folder + "' in parents and trashed=false");
    }

    /**
     * Creates the file, or replaces the content of the one with the same name. Returns what Drive
     * then holds (id, name, size, md5Checksum), so the caller can check it.
     */
    JSONObject upload(String folder, String name, byte[] content) throws IOException, JSONException {
        if (!name.matches("[A-Za-z0-9._-]+")) throw new IOException("name");
        JSONArray same = query("'" + folder + "' in parents and name='" + name + "' and trashed=false");
        if (same.length() > 0)
            return json("PATCH", "/upload/drive/v3/files/" + same.getJSONObject(0).getString("id")
                    + "?uploadType=media&fields=" + FIELDS, "application/octet-stream", content);
        String edge = "talers-" + System.nanoTime();
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.write(("--" + edge + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"
                + new JSONObject().put("name", name).put("parents", new JSONArray().put(folder))
                + "\r\n--" + edge + "\r\nContent-Type: application/octet-stream\r\n\r\n").getBytes("UTF-8"));
        body.write(content);
        body.write(("\r\n--" + edge + "--\r\n").getBytes("UTF-8"));
        return json("POST", "/upload/drive/v3/files?uploadType=multipart&fields=" + FIELDS,
                "multipart/related; boundary=" + edge, body.toByteArray());
    }

    byte[] download(String id) throws IOException {
        if (!id.matches("[A-Za-z0-9_-]+")) throw new IOException("id");
        return call("GET", "/drive/v3/files/" + id + "?alt=media", null, null);
    }

    /**
     * Moves the oldest copies of one kind to Drive's trash, where they stay for 30 more days.
     * Only files named like the app's own copies count; the newest `keep` days stay, with every
     * file of those days if a name repeats. Called after a new copy was uploaded and checked;
     * a failed listing throws before anything is trashed.
     */
    void prune(String folder, String suffix, int keep) throws IOException, JSONException {
        if (keep < 1) throw new IllegalArgumentException("keep");
        JSONArray files = list(folder);
        List<String> days = new ArrayList<String>();
        for (int i = 0; i < files.length(); i++) {
            String name = files.getJSONObject(i).getString("name");
            if (name.matches("Talers-\\d{4}-\\d\\d-\\d\\d\\" + suffix) && !days.contains(name)) days.add(name);
        }
        Collections.sort(days, Collections.reverseOrder());
        if (days.size() <= keep) return;
        Set<String> old = new HashSet<String>(days.subList(keep, days.size()));
        for (int i = 0; i < files.length(); i++) {
            JSONObject f = files.getJSONObject(i);
            if (old.contains(f.getString("name")))
                call("PATCH", "/drive/v3/files/" + f.getString("id"), "application/json", "{\"trashed\":true}".getBytes("UTF-8"));
        }
    }
}
