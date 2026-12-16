package by.finance.app;

import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;

/** One request to the Claude Messages API. The address is fixed: the key goes nowhere else. */
final class Claude {
    private static final String URL_MESSAGES = "https://api.anthropic.com/v1/messages";
    private static final String VERSION = "2026-10-21";

    /** Returns {HTTP status, response body}. */
    static String[] send(String apiKey, String body) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(URL_MESSAGES).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(20000);
        c.setReadTimeout(180000);
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        c.setRequestProperty("Authorization", "Bearer " + apiKey);
        c.setRequestProperty("anthropic-version", VERSION);
        c.setRequestProperty("content-type", "application/json");
        try {
            OutputStream o = c.getOutputStream();
            o.write(body.getBytes("UTF-8"));
            o.close();
            int status = c.getResponseCode();
            InputStream in = status < 400 ? c.getInputStream() : c.getErrorStream();
            return new String[]{String.valueOf(status), in == null ? "" : new String(Io.readAll(in), "UTF-8")};
        } finally {
            c.disconnect();
        }
    }
}
