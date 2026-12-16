package by.finance.app;

import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;

/** Downloads one of a fixed set of public exchange rate pages; nothing about the user is sent. */
final class Rates {
    static String url(String key) {
        if ("nbrb_usd".equals(key)) return "https://api.nbrb.by/exrates/rates/USD?parammode=2";
        if ("nbrb_eur".equals(key)) return "https://api.nbrb.by/exrates/rates/EUR?parammode=2";
        if ("nbrb_rub".equals(key)) return "https://api.nbrb.by/exrates/rates/RUB?parammode=2";
        if ("bsb".equals(key)) return "https://mobile.bsb.by/api/v1/free-zone-management/exchange-rates/rates";
        if ("mtbank".equals(key)) return "https://www.mtbank.by/currxml.php?ver=2";
        if ("mtbank_page".equals(key)) return "https://www.mtbank.by/courses/";
        return null;
    }

    static String download(String url, String post) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) Talers/20");
        if (post != null) {
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("Accept", "application/json");
            c.setRequestProperty("Accept-Language", "ru-RU");
        }
        try {
            if (post != null) {
                OutputStream o = c.getOutputStream();
                o.write(post.getBytes("UTF-8"));
                o.close();
            }
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            InputStream in = c.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                if (out.size() > 4000000) throw new IOException("too large");
            }
            byte[] bytes = out.toByteArray();
            String head = new String(bytes, 0, Math.min(bytes.length, 2000), "ISO-8859-1").toLowerCase();
            String type = String.valueOf(c.getContentType()).toLowerCase();
            boolean cyr = type.contains("windows-1251") || head.contains("windows-1251");
            return new String(bytes, cyr ? "windows-1251" : "UTF-8");
        } finally {
            c.disconnect();
        }
    }
}
