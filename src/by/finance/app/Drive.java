package by.finance.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;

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
    private static final String FOLDER_TYPE = "application/vnd.google-apps.folder";

    private final String base, token;

    Drive(String base, String token) {
        this.base = base;
        this.token = token;
    }

    private byte[] call(String method, String path, String type, byte[] body) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(base + path).openConnection();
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
            o.write(body);
            o.close();
        }
        int status = c.getResponseCode();
        if (status == 401) throw new Unauthorized();
        if (status >= 300) {
            String text = c.getErrorStream() == null ? "" : new String(Io.readAll(c.getErrorStream()), "UTF-8");
            try { text = new JSONObject(text).getJSONObject("error").getString("message"); }
            catch (JSONException ignored) { }
            throw new IOException(status + " " + text);
        }
        return Io.readAll(c.getInputStream());
    }

    private JSONObject json(String method, String path, String type, byte[] body) throws IOException, JSONException {
        return new JSONObject(new String(call(method, path, type, body), "UTF-8"));
    }

    private JSONArray query(String q) throws IOException, JSONException {
        return json("GET", "/drive/v3/files?pageSize=200&orderBy=name%20desc&fields=files(id,name,size)&q="
                + URLEncoder.encode(q, "UTF-8"), null, null).getJSONArray("files");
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

    /** Creates the file, or replaces the content of the one with the same name. */
    void upload(String folder, String name, byte[] content) throws IOException, JSONException {
        JSONArray same = query("'" + folder + "' in parents and name='" + name + "' and trashed=false");
        if (same.length() > 0) {
            call("PATCH", "/upload/drive/v3/files/" + same.getJSONObject(0).getString("id") + "?uploadType=media",
                    "application/octet-stream", content);
            return;
        }
        String edge = "talers-" + System.nanoTime();
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        body.write(("--" + edge + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"
                + new JSONObject().put("name", name).put("parents", new JSONArray().put(folder))
                + "\r\n--" + edge + "\r\nContent-Type: application/octet-stream\r\n\r\n").getBytes("UTF-8"));
        body.write(content);
        body.write(("\r\n--" + edge + "--\r\n").getBytes("UTF-8"));
        call("POST", "/upload/drive/v3/files?uploadType=multipart", "multipart/related; boundary=" + edge, body.toByteArray());
    }

    byte[] download(String id) throws IOException {
        if (!id.matches("[A-Za-z0-9_-]+")) throw new IOException("id");
        return call("GET", "/drive/v3/files/" + id + "?alt=media", null, null);
    }

    /** Moves the oldest copies of one kind to Drive's trash, where they stay for 30 more days. */
    void prune(String folder, String suffix, int keep) throws IOException, JSONException {
        JSONArray files = list(folder);
        int seen = 0;
        for (int i = 0; i < files.length(); i++) {
            JSONObject f = files.getJSONObject(i);
            String name = f.getString("name");
            if (!name.matches("Talers-\\d{4}-\\d\\d-\\d\\d\\" + suffix) || ++seen <= keep) continue;
            call("PATCH", "/drive/v3/files/" + f.getString("id"), "application/json", "{\"trashed\":true}".getBytes("UTF-8"));
        }
    }
}
