package by.finance.app;

import java.util.ArrayList;
import java.util.List;

/** What Bridge.java calls, noting that it was reached. */
final class Fakes {
    static final List<String> reached = new ArrayList<String>();
    static void note(String s) { reached.add(s); }
}
