package by.finance.app;

/** When coming back to the app asks for the PIN again. Plain Java, tested without a phone. */
final class LockPolicy {
    /** A quick switch to another app and back does not ask again. */
    static final long GRACE = 15000;

    /**
     * @param computer a computer is connected: its user goes back and forth between the two, so
     *                 having been in the background is no reason to lock. Judged at the moment of
     *                 coming back: once the connection has ended the usual rule holds again, also
     *                 for the time spent away before.
     * @param leftAt   when the app went to the background, 0 when it did not
     * @param ownScreenUntil until when a screen opened by the app (camera, file dialog) is excused, 0 for none
     */
    static boolean lockOnReturn(boolean computer, long leftAt, long ownScreenUntil, long now) {
        if (computer) return false;
        return leftAt != 0 && now - leftAt > GRACE || ownScreenUntil != 0 && now > ownScreenUntil;
    }

    /** At start: a screen Android made anew while a computer was connected stays open if it was open. */
    static boolean lockOnStart(boolean pin, boolean computer, boolean wasOpen) {
        return pin && !(computer && wasOpen);
    }
}
