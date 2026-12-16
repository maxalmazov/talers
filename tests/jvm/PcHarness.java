import android.database.sqlite.SQLiteDatabase;
import by.finance.app.DbAccess;
import by.finance.app.PcAccess;
import java.io.File;
import java.net.InetAddress;
import java.nio.file.Files;
import org.json.JSONArray;
import org.json.JSONObject;

/** The real WebServer and FinanceDb on this machine; prints the address and the code. */
public class PcHarness {
    public static void main(String[] args) throws Exception {
        final DbAccess db = new DbAccess(new SQLiteDatabase(args[0]));
        final File assets = new File(args[1]);
        System.out.println(PcAccess.start(new PcAccess.Api() {
            public byte[] asset(String p) {
                try { return Files.readAllBytes(new File(assets, p).toPath()); } catch (Exception e) { return null; }
            }
            public synchronized String call(String m, JSONArray a) throws Exception {
                switch (m) {
                    case "lang": return "\"ru\"";
                    case "dbLoad": return JSONObject.quote(db.load());
                    case "dbWrite": db.write(a.getString(0)); return "true";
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
        }, InetAddress.getByName("127.0.0.1")));
    }
}
