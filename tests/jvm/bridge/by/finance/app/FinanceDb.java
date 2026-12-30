package by.finance.app;

final class FinanceDb {
    static FinanceDb get(android.content.Context c) { return new FinanceDb(); }
    static void drop(android.content.Context c) { Fakes.note("drop"); }
    String meta(String k) { return k.equals("dark") ? "true" : null; }
    String load() { Fakes.note("load"); return "{\"tx\":[]}"; }
    String write(String d) { Fakes.note("write"); return "{\"ok\":true}"; }
    long revision() { return 1; }
    String since(long r) { Fakes.note("since"); return "{}"; }
    void reset() { Fakes.note("reset"); }
    void compact() { Fakes.note("compact"); }
}
