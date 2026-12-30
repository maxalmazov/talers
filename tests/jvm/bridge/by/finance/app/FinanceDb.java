package by.finance.app;

final class FinanceDb {
    static FinanceDb get(android.content.Context c) { return new FinanceDb(); }
    static void drop(android.content.Context c) { Fakes.note("drop"); }
    static boolean damaged, aside;
    static boolean broken(android.content.Context c) { Fakes.note("broken"); return damaged; }
    static void startAnew(android.content.Context c) { Fakes.note("startAnew"); }
    static void written(android.content.Context c) { Fakes.note("written"); }
    static java.io.File damagedFile(android.content.Context c) { Fakes.note("damagedFile"); return null; }
    static boolean hasDamaged(android.content.Context c) { Fakes.note("hasDamaged"); return aside; }
    static void forgetDamaged(android.content.Context c) { Fakes.note("forgetDamaged"); }
    String meta(String k) { return k.equals("dark") ? "true" : null; }
    String load() { Fakes.note("load"); return "{\"tx\":[]}"; }
    String write(String d) { Fakes.note("write"); return "{\"ok\":true}"; }
    long revision() { return 1; }
    String since(long r) { Fakes.note("since"); return "{}"; }
    void reset() { Fakes.note("reset"); }
    void compact() { Fakes.note("compact"); }
}
