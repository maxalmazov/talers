package by.finance.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.*;

/**
 * Which reminders are due. The web part works out every reminder of the coming weeks (it knows the
 * recurring rules) and hands the list over; this decides, with no Android classes so the JVM tests
 * run it, which of them to show now and when to look again. Each reminder has an id made of its
 * rule, payment date and days before, so it is shown once however often the list is handed over or
 * checked.
 */
final class ReminderQueue {
    /** How long a missed reminder is still worth showing. */
    static final int LATE_DAYS = 3;

    /** The hour of a list that names none. */
    static final String TIME = "09:00";

    /**
     * What to show at {@code now} (HH:MM) of {@code today}. Entries look like
     * {"id", "at" (YYYY-MM-DD), "time" (HH:MM), "title", "text"}; nothing is shown before its hour.
     */
    static List<JSONObject> due(JSONArray all, String today, String now, Set<String> shown) throws JSONException {
        List<JSONObject> out = new ArrayList<JSONObject>();
        String oldest = minusDays(today, LATE_DAYS);
        Set<String> seen = new HashSet<String>();
        for (int i = 0; i < all.length(); i++) {
            JSONObject r = all.getJSONObject(i);
            String id = r.getString("id"), at = r.getString("at");
            if (shown.contains(id) || !seen.add(id)) continue;
            if (at.compareTo(today) <= 0 && at.compareTo(oldest) >= 0 && now.compareTo(r.optString("time", TIME)) >= 0)
                out.add(r);
        }
        return out;
    }

    /** The first moment "YYYY-MM-DD HH:MM" after now at which something becomes due; null when there is none. */
    static String next(JSONArray all, String today, String now, Set<String> shown) throws JSONException {
        String after = today + " " + now, oldest = minusDays(today, LATE_DAYS), best = null;
        for (int i = 0; i < all.length(); i++) {
            JSONObject r = all.getJSONObject(i);
            if (shown.contains(r.getString("id")) || r.getString("at").compareTo(oldest) < 0) continue;
            // a missed one waits for its hour of today
            String at = r.getString("at").compareTo(today) < 0 ? today : r.getString("at");
            String when = at + " " + r.optString("time", TIME);
            if (when.compareTo(after) > 0 && (best == null || when.compareTo(best) < 0)) best = when;
        }
        return best;
    }

    /** Ids still worth remembering as shown: those in the current list, so the set stays small. */
    static Set<String> keep(JSONArray all, Set<String> shown) throws JSONException {
        Set<String> ids = new HashSet<String>();
        for (int i = 0; i < all.length(); i++) ids.add(all.getJSONObject(i).getString("id"));
        Set<String> out = new HashSet<String>(shown);
        out.retainAll(ids);
        return out;
    }

    static String minusDays(String day, int n) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        c.clear();
        c.set(Integer.parseInt(day.substring(0, 4)), Integer.parseInt(day.substring(5, 7)) - 1, Integer.parseInt(day.substring(8, 10)));
        c.add(Calendar.DAY_OF_MONTH, -n);
        return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }
}
