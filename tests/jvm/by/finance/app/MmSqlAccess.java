package by.finance.app;

import org.json.JSONArray;
import org.json.JSONObject;

/** MmSql is package private: what the tests may see of it. */
public final class MmSqlAccess {
    public static String queries() throws Exception {
        JSONObject res = new JSONObject();
        for (String[] q : MmSql.READ) res.put(q[0], q[1]);
        return res.toString();
    }

    /** [[sql, [args]], ...] for a list of changes; throws for one that is refused. */
    public static String statements(String ops) throws Exception {
        JSONArray in = new JSONArray(ops), res = new JSONArray();
        for (int i = 0; i < in.length(); i++)
            for (MmSql.Statement s : MmSql.write(in.getJSONArray(i))) {
                JSONArray args = new JSONArray();
                for (Object a : s.args) args.put(a == null ? JSONObject.NULL : a);
                res.put(new JSONArray().put(s.sql).put(args));
            }
        return res.toString();
    }
}
