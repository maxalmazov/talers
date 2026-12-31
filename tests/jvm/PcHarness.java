import android.database.sqlite.SQLiteDatabase;
import by.finance.app.DbAccess;
import by.finance.app.PcAccess;
import java.io.*;
import java.net.InetAddress;
import java.nio.file.Files;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The real WebServer and FinanceDb on this machine; prints the address and the code. On stdin it takes
 * what the phone's own page asks the same database for (load, rev, since N, write JSON), "stop" and
 * "start PORT" for the connection, and "lose" to drop the answer to the next write after doing it.
 */
public class PcHarness {
    public static void main(String[] args) throws Exception {
        final DbAccess db = new DbAccess(new SQLiteDatabase(args[0]));
        final File assets = new File(args[1]);
        final PcAccess.Api api = new PcAccess.Api() {
            public byte[] asset(String p) {
                try { return Files.readAllBytes(new File(assets, p).toPath()); } catch (Exception e) { return null; }
            }
            public synchronized String call(String m, JSONArray a) throws Exception {
                switch (m) {
                    case "lang": return "\"ru\"";
                    case "dbLoad": return JSONObject.quote(db.load());
                    case "dbWrite": {
                        String r = db.writeAs(a.getString(0));
                        if (lose) {
                            lose = false;
                            PcAccess.stop();
                            throw new Error("the connection broke after the write");
                        }
                        return JSONObject.quote(r);
                    }
                    case "dbSince": return JSONObject.quote(db.since(Long.parseLong(a.getString(0))));
                    case "dbRev": return "\"" + db.revision() + "\"";
                    case "hasBase": return "false";
                    case "setSql": case "prunePhotos": case "compact": return "true";
                    case "pending": case "apiKeyHint": case "photo": return "\"\"";
                    case "exportBackup": return "\"aGk=\"";
                    case "fetchRates": return "[\"false\",\"\"]";
                    default: return null;
                }
            }
            public String upload(String kind, byte[] bytes) { return kind.equals("photo") ? "\"a.jpg\"" : "false"; }
            public void tooManyTries() { System.out.println("STOPPED"); }
            public String lang() { return System.getProperty("lang", "ru"); }
            public void loggedIn() { logins++; }
            public void done() { done = true; }
        };
        final InetAddress here = InetAddress.getByName("127.0.0.1");
        // with "tls" (pc_https_test.py, which compiles TlsHarness too) over HTTPS
        System.out.println(args.length > 2 ? (String) Class.forName("by.finance.app.TlsBridge")
                .getMethod("start", PcAccess.Api.class, String.class).invoke(null, api, args[2]) : PcAccess.start(api, here, 0));
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
        PrintStream out = new PrintStream(System.out, true, "UTF-8");
        for (String l; (l = in.readLine()) != null; ) {
            try {
                if (l.equals("load")) out.println(db.load());
                else if (l.equals("rev")) out.println(db.revision());
                else if (l.startsWith("since ")) out.println(db.since(Long.parseLong(l.substring(6))));
                else if (l.startsWith("write ")) out.println(db.writeAs(l.substring(6)));
                else if (l.equals("reset")) { db.reset(); out.println("ok"); }
                else if (l.startsWith("lang ")) { System.setProperty("lang", l.substring(5)); out.println("ok"); }
                else if (l.equals("code")) out.println(PcAccess.code());
                else if (l.equals("events")) out.println(logins + " " + done);
                else if (l.startsWith("idle ")) { PcAccess.idleLimit(Long.parseLong(l.substring(5))); out.println("ok"); }
                else if (l.startsWith("slow ")) { PcAccess.slow(Long.parseLong(l.substring(5))); out.println("ok"); }
                else if (l.equals("lose")) { lose = true; out.println("ok"); }
                else if (l.equals("stop")) { PcAccess.stop(); out.println("ok"); }
                else if (l.startsWith("start ")) out.println(PcAccess.start(api, here, Integer.parseInt(l.substring(6))));
            } catch (Exception e) { out.println("ERR " + e); }
        }
        // no one at the other end of stdin (pc_test.py): the server goes on
        Thread.sleep(Long.MAX_VALUE);
    }

    private static volatile boolean lose, done;
    private static volatile int logins;
}
