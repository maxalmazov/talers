package by.finance.app;

import org.json.JSONArray;
import org.json.JSONObject;
import java.util.*;

/** ReminderQueue: which payment reminders to show now, each once. Run by tests/drive_test.py. */
public class ReminderTest {
    static int checks;

    static void ok(boolean cond, String what) {
        if (!cond) throw new AssertionError(what);
        checks++;
    }

    static JSONObject r(String id, String at) throws Exception {
        return new JSONObject().put("id", id).put("at", at).put("title", "t").put("text", "x");
    }

    static List<String> ids(List<JSONObject> list) throws Exception {
        List<String> out = new ArrayList<String>();
        for (JSONObject o : list) out.add(o.getString("id"));
        return out;
    }

    public static void main(String[] args) throws Exception {
        JSONArray all = new JSONArray()
            .put(r("rent|2027-01-31|3", "2027-01-28"))
            .put(r("rent|2027-01-31|0", "2027-01-31"))
            .put(r("net|2027-01-29|0", "2027-01-29"))
            .put(r("net|2027-01-29|0", "2027-01-29")) // handed over twice
            .put(r("old|2027-01-20|0", "2027-01-20")) // too late to be worth showing
            .put(r("gym|2027-01-27|0", "2027-01-26")); // missed while the phone was off
        Set<String> shown = new HashSet<String>();
        List<String> now = ids(ReminderQueue.due(all, "2027-01-29", shown));
        ok(now.equals(Arrays.asList("rent|2027-01-31|3", "net|2027-01-29|0", "gym|2027-01-27|0")), "due " + now);
        shown.addAll(now);
        ok(ReminderQueue.due(all, "2027-01-29", shown).isEmpty(), "shown once");
        ok(ids(ReminderQueue.due(all, "2027-01-31", shown)).equals(Arrays.asList("rent|2027-01-31|0")), "on the day");

        // the rule is edited: the list no longer has the old reminders, the shown set forgets them
        JSONArray edited = new JSONArray().put(r("rent|2027-01-31|0", "2027-01-31"));
        Set<String> kept = ReminderQueue.keep(edited, shown);
        ok(kept.isEmpty(), "keep " + kept);
        ok(ReminderQueue.due(new JSONArray(), "2027-01-31", kept).isEmpty(), "empty list");

        ok(ReminderQueue.minusDays("2027-03-01", 3).equals("2027-02-26"), "across February");
        ok(ReminderQueue.minusDays("2028-03-01", 1).equals("2028-02-29"), "leap year");
        ok(ReminderQueue.minusDays("2027-01-02", 3).equals("2026-12-30"), "across the year");
        System.out.println("reminders: ok (" + checks + " checks)");
    }
}
