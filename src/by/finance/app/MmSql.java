package by.finance.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Iterator;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Every SQL statement that runs on a Money Manager file. The page says what to add or change
 * (data/moneymanager.js), never how: it sends no SQL, so neither it nor the computer can run any.
 */
final class MmSql {
    /** What is read from a file: the name the page knows it by, and the query. */
    static final String[][] READ = {
        {"tx", "select uid,DO_TYPE,WDATE,ZDATE,ZMONEY,AMOUNT_ACCOUNT,assetUid,toAssetUid,ctgUid,ZCONTENT,ZDATA,txUidTrans from INOUTCOME where ifnull(IS_DEL,0)=0"},
        {"accounts", "select uid,NIC_NAME,groupUid,ZDATA,currencyUid,ORDERSEQ from ASSETS"},
        {"groups", "select uid,ACC_GROUP_NAME from ASSETGROUP"},
        {"cats", "select uid,NAME,TYPE,pUid,STATUS,C_IS_DEL from ZCATEGORY"},
        {"cur", "select uid,ISO,RATE,SYMBOL,NAME,DECIMAL_POINT from CURRENCY"},
        {"tags", "select uid,name,isDel from TAG"},
        {"txtags", "select txUid,tagUid from TX_TAG where ifnull(isDel,0)=0 order by tagUid"},
        {"budgetRows", "select uid,targetUid,IS_TOTAL,IS_DEL from BUDGET where DO_TYPE=1"},
        {"deleted", "select uid from INOUTCOME where IS_DEL=1"},
        {"budgets", "select b.targetUid,b.IS_TOTAL,a.BUDGET_PERIOD,a.AMOUNT from BUDGET b join BUDGET_AMOUNT a on a.budgetUid=b.uid where ifnull(b.IS_DEL,0)=0 and ifnull(a.IS_DEL,0)=0 and b.DO_TYPE=1"},
    };

    private static final List<String> TABLES = Arrays.asList(
            "CURRENCY", "ASSETGROUP", "ASSETS", "ZCATEGORY", "TAG", "TX_TAG", "BUDGET", "INOUTCOME");
    private static final Pattern COLUMN = Pattern.compile("[A-Za-z_][A-Za-z0-9_]*");

    static final class Statement {
        final String sql;
        final Object[] args;

        Statement(String sql, Object... args) {
            this.sql = sql;
            this.args = args;
        }
    }

    private static Object value(Object v) {
        if (v == null || v == JSONObject.NULL) return null;
        if (v instanceof JSONObject || v instanceof JSONArray) throw new IllegalArgumentException("value");
        return v;
    }

    /**
     * The statements of one change: ["add", table, row], ["set", table, row, uid],
     * ["untag", time, record], ["budgetBack", time, budget], ["amount", budget, month, amount, time].
     * Anything else is refused.
     */
    static List<Statement> write(JSONArray op) throws JSONException {
        List<Statement> res = new ArrayList<>();
        String kind = op.getString(0);
        if (kind.equals("add") || kind.equals("set")) {
            String table = op.getString(1);
            if (!TABLES.contains(table)) throw new IllegalArgumentException("table " + table);
            JSONObject row = op.getJSONObject(2);
            StringBuilder names = new StringBuilder(), marks = new StringBuilder();
            List<Object> args = new ArrayList<>();
            for (Iterator<?> keys = row.keys(); keys.hasNext(); ) {
                String column = (String) keys.next();
                if (!COLUMN.matcher(column).matches()) throw new IllegalArgumentException("column " + column);
                if (names.length() > 0) {
                    names.append(',');
                    marks.append(',');
                }
                names.append(column).append(kind.equals("set") ? "=?" : "");
                marks.append('?');
                args.add(value(row.get(column)));
            }
            if (kind.equals("add")) {
                res.add(new Statement("insert into " + table + " (" + names + ") values (" + marks + ")", args.toArray()));
            } else {
                args.add(value(op.get(3)));
                res.add(new Statement("update " + table + " set " + names + " where uid=?", args.toArray()));
            }
        } else if (kind.equals("untag")) {
            res.add(new Statement("update TX_TAG set isDel=1,utime=? where txUid=? and tagUid not like 'system!_%' escape '!'",
                    value(op.get(1)), value(op.get(2))));
        } else if (kind.equals("budgetBack")) {
            res.add(new Statement("update BUDGET set IS_DEL=0,MODIFY_DATE=? where uid=?", value(op.get(1)), value(op.get(2))));
        } else if (kind.equals("amount")) {
            Object id = value(op.get(1)), month = value(op.get(2)), amount = value(op.get(3)), now = value(op.get(4));
            res.add(new Statement("update BUDGET_AMOUNT set AMOUNT=?,IS_DEL=0,MODIFY_DATE=? where budgetUid=? and BUDGET_PERIOD=?",
                    amount, now, id, month));
            res.add(new Statement("insert into BUDGET_AMOUNT (UID,IS_DEL,AMOUNT,BUDGET_PERIOD,MODIFY_DATE,budgetUid,isSynced)"
                    + " select ?,0,?,?,?,?,0 where not exists(select 1 from BUDGET_AMOUNT where budgetUid=? and BUDGET_PERIOD=?)",
                    id + "_" + month, amount, month, now, id, id, month));
        } else {
            throw new IllegalArgumentException("op " + kind);
        }
        return res;
    }
}
