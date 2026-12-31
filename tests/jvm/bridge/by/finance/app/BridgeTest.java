package by.finance.app;

import java.io.*;
import java.lang.reflect.Method;
import java.util.*;

/**
 * Calls every method the page can call, on a locked phone. A method is either refused (it reaches
 * nothing behind the bridge and tells nothing) or named in OPEN: a new one has to be decided on.
 */
public class BridgeTest {
    /* the lock itself, looks, and what tells nothing about the user's data */
    static final List<String> OPEN = Arrays.asList("lang", "look", "dbRev", "setSql", "hasBase", "remindersAllowed",
            "pcStop", "fetchRates", "openUrl", "driveStatus", "lockStatus", "lockSet", "lockNow", "lockCheck",
            "lockUnlock", "lockRemove", "lockBio", "lockPrompt", "lockRecover", "setBars", "setBack", "setZoom");

    static void ok(boolean good, String what) {
        if (!good) throw new AssertionError(what);
    }

    static Object[] arguments(Method m) {
        Object[] a = new Object[m.getParameterTypes().length];
        for (int i = 0; i < a.length; i++) {
            Class<?> t = m.getParameterTypes()[i];
            a[i] = t == String.class ? "[]" : t == boolean.class ? (Object) Boolean.TRUE : (Object) 1;
        }
        return a;
    }

    public static void main(String[] args) throws Exception {
        MainActivity app = new MainActivity();
        app.dir = new File(args[0]);
        File old = new File(app.dir, "data.json");
        FileWriter w = new FileWriter(old);
        w.write("{\"secret\":1}");
        w.close();
        Bridge phone = new Bridge(app);
        app.locked = true;
        int refused = 0;
        for (Method m : Bridge.class.getDeclaredMethods()) {
            if (m.getAnnotation(android.webkit.JavascriptInterface.class) == null || OPEN.contains(m.getName())) continue;
            Fakes.reached.clear();
            Object r = m.invoke(phone, arguments(m));
            // askClaude answers the page's callback, so that it does not wait for ever
            if (m.getName().equals("askClaude"))
                ok(Fakes.reached.equals(Arrays.asList("js window.onClaude(1,0,'locked')")), "askClaude " + Fakes.reached);
            else ok(Fakes.reached.isEmpty(), m.getName() + " reached " + Fakes.reached);
            ok(r == null || r.equals("") || r.equals("ERROR") || r.equals("locked") || r.equals(Boolean.FALSE),
                    m.getName() + " told " + r);
            refused++;
        }
        ok(old.exists(), "forget removed a file");
        ok(phone.look().contains("dark"), "the lock screen knows the colors");

        // the computer has its own instance and goes on working
        Bridge computer = new Bridge(app, true);
        ok(computer.dbLoad().contains("tx") && computer.dbWrite("{}").contains("ok") && computer.dbSince("1").equals("{}"),
                "the computer while the phone is locked");

        // and after the PIN the phone works again
        ok(phone.lockUnlock("1234").equals("ok"), "unlock");
        Fakes.reached.clear();
        ok(phone.dbLoad().contains("tx") && phone.dbWrite("{}").contains("ok"), "read and write after the PIN");
        phone.exportFile("a.json", "{}");
        ok(Fakes.reached.equals(Arrays.asList("broken", "load", "broken", "write", "written", "save")), "after the PIN: " + Fakes.reached);
        // damaged data is neither read nor written, and a file put aside keeps every photo
        FinanceDb.damaged = FinanceDb.aside = true;
        Fakes.reached.clear();
        ok(phone.dbLoad().equals("DAMAGED") && phone.dbWrite("{}").equals("") && phone.dbSince("1").equals(""), "damaged");
        phone.prunePhotos("[]");
        ok(Fakes.reached.equals(Arrays.asList("broken", "broken", "broken", "hasDamaged")), "while damaged: " + Fakes.reached);
        FinanceDb.damaged = FinanceDb.aside = false;
        Fakes.reached.clear();
        phone.prunePhotos("[]");
        ok(Fakes.reached.equals(Arrays.asList("hasDamaged", "keepOnly")), "pruning: " + Fakes.reached);
        // a full reset ends the computer connection and destroys its certificate key, before the data
        Fakes.reached.clear();
        phone.forget(true);
        ok(Fakes.reached.indexOf("pcStop") == 0 && Fakes.reached.indexOf("pcKeys") == 1
                && Fakes.reached.contains("drop"), "a full reset: " + Fakes.reached);
        Fakes.reached.clear();
        phone.forget(false);
        ok(!Fakes.reached.contains("pcStop") && !Fakes.reached.contains("pcKeys"), "records only: " + Fakes.reached);
        System.out.println("bridge: " + refused + " methods refused while locked: ok");
    }
}
