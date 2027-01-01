package app.ladaniwa.kadr;

import java.util.function.IntConsumer;

/**
 * Only an explicit user action owns an orientation override, never normal playback or rotation.
 * Keeps the exact original system request (including UNSPECIFIED). No reference to the Activity or player.
 */
final class FullscreenOrientation {
    private Integer original;
    private int override;

    boolean isExplicit() { return original != null; }

    boolean enter(int current, int landscape, IntConsumer apply) {
        if (isExplicit()) return false;
        try {
            if (current != landscape) apply.accept(landscape);
        } catch (IllegalStateException unavailable) {
            return false; // e.g. an activity the window manager cannot rotate
        }
        original = current;
        override = landscape;
        return true;
    }

    boolean restore(int current, IntConsumer apply) {
        if (original == null) return false;
        final int previous = original;
        original = null;
        if (current == override && current != previous) {
            try { apply.accept(previous); }
            catch (IllegalStateException unavailable) { return false; }
        }
        return true;
    }
}
