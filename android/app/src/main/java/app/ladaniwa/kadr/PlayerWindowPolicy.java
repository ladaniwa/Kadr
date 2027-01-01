package app.ladaniwa.kadr;

/** Activity-local authority. Never stores play intent and never starts a player. */
final class PlayerWindowPolicy {
    static final long ENTRY_TIMEOUT_MS = 1000L;
    private boolean started, resumed;
    private long entrySince = -1L;

    void start() { started = true; }
    void resume() { resumed = started; clearEntry(); }
    boolean isResumed() { return started && resumed; }
    boolean requestPip(long now) {
        if (!isResumed() || entrySince >= 0) return false;
        entrySince = now;
        return true;
    }
    // Called only for an observed true -> false PiP transition. Paused video and its token
    // survive the short, visible return to fullscreen; no command can start playback yet.
    boolean beginPipExit(long now) {
        if (!started || resumed) return false;
        entrySince = now;
        return true;
    }
    void clearEntry() { entrySince = -1L; }
    boolean pause(boolean actualPip, long now) {
        resumed = false;
        return mayContinue(actualPip, now);
    }
    void stop() { started = false; resumed = false; clearEntry(); }
    boolean mayControl(boolean actualPip) { return started && (resumed || actualPip); }
    boolean mayContinue(boolean actualPip, long now) {
        return mayControl(actualPip) ||
            (started && entrySince >= 0 && now >= entrySince && now - entrySince < ENTRY_TIMEOUT_MS);
    }

    // Standard (non-expanded) PiP range: keep rounded Rationals inside 1:2.39 .. 2.39:1.
    static int pipNumerator(double aspect) {
        if (!Double.isFinite(aspect) || aspect <= 0) aspect = 16.0 / 9.0;
        return (int) Math.round(Math.max(.42, Math.min(2.38, aspect)) * 10000);
    }
    static int volumeIndex(int min, int max, float fraction) {
        if (min < 0 || max <= min || !Float.isFinite(fraction)) return -1;
        return min + Math.round((max - min) * Math.max(0f, Math.min(1f, fraction)));
    }
}
