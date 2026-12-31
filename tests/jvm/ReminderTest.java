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
        List<String> now = ids(ReminderQueue.due(all, "2027-01-29", "12:00", shown));
        ok(now.equals(Arrays.asList("rent|2027-01-31|3", "net|2027-01-29|0", "gym|2027-01-27|0")), "due " + now);
        shown.addAll(now);
        ok(ReminderQueue.due(all, "2027-01-29", "12:00", shown).isEmpty(), "shown once");
        ok(ids(ReminderQueue.due(all, "2027-01-31", "12:00", shown)).equals(Arrays.asList("rent|2027-01-31|0")), "on the day");

        // the rule is edited: the list no longer has the old reminders, the shown set forgets them
        JSONArray edited = new JSONArray().put(r("rent|2027-01-31|0", "2027-01-31"));
        Set<String> kept = ReminderQueue.keep(edited, shown);
        ok(kept.isEmpty(), "keep " + kept);
        ok(ReminderQueue.due(new JSONArray(), "2027-01-31", "12:00", kept).isEmpty(), "empty list");

        ok(ReminderQueue.minusDays("2027-03-01", 3).equals("2027-02-26"), "across February");
        ok(ReminderQueue.minusDays("2028-03-01", 1).equals("2028-02-29"), "leap year");
        ok(ReminderQueue.minusDays("2027-01-02", 3).equals("2026-12-30"), "across the year");
        // nothing before its hour; the next job is set for that hour
        JSONArray timed = new JSONArray()
            .put(r("a|2027-02-01|0", "2027-02-01").put("time", "18:30"))
            .put(r("b|2027-02-03|0", "2027-02-03")); // no hour named: 09:00
        Set<String> none = new HashSet<String>();
        ok(ReminderQueue.due(timed, "2027-02-01", "18:29", none).isEmpty(), "before its hour");
        ok(ReminderQueue.due(timed, "2027-02-01", "18:30", none).size() == 1, "at its hour");
        ok(ReminderQueue.due(timed, "2027-02-02", "08:00", none).isEmpty(), "a missed one waits for the hour too");
        ok("2027-02-01 18:30".equals(ReminderQueue.next(timed, "2027-02-01", "07:00", none)), "next today");
        ok("2027-02-02 18:30".equals(ReminderQueue.next(timed, "2027-02-02", "08:00", none)), "a missed one, today");
        ok("2027-02-03 09:00".equals(ReminderQueue.next(timed, "2027-02-02", "20:00", new HashSet<String>(Arrays.asList("a|2027-02-01|0")))), "next day");
        ok(ReminderQueue.next(timed, "2027-02-03", "09:00", new HashSet<String>(Arrays.asList("a|2027-02-01|0"))) == null, "nothing later");
        System.out.println("reminders: ok (" + checks + " checks)");
    }
}
