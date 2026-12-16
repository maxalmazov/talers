import android.database.sqlite.SQLiteDatabase;
import by.finance.app.DbAccess;
import java.io.*;

/** Runs the real FinanceDb; one command per line on stdin, so the browser tests can use it. */
public class DbServer {
    public static void main(String[] a) throws Exception {
        DbAccess db = new DbAccess(new SQLiteDatabase(a[0]));
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
        PrintStream out = new PrintStream(System.out, true, "UTF-8");
        String line;
        while ((line = in.readLine()) != null) {
            try {
                if (line.equals("load")) out.println("OK " + db.load());
                else if (line.equals("reset")) { db.reset(); out.println("OK "); }
                else { db.write(line.substring(6)); out.println("OK "); }
            } catch (Exception e) { out.println("ERR " + e); }
        }
    }
}
