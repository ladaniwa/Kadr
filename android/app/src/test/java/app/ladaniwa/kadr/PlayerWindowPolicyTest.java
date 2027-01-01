package app.ladaniwa.kadr;

import org.junit.Test;
import static org.junit.Assert.*;

public class PlayerWindowPolicyTest {
    @Test public void normalBackgroundAndStalePipCannotContinue() {
        PlayerWindowPolicy p = new PlayerWindowPolicy();
        assertFalse(p.mayControl(true));
        p.start(); p.resume();
        assertTrue(p.mayControl(false));
        assertFalse(p.pause(false, 120));
        assertFalse(p.mayControl(false));
        p.stop();
        assertFalse(p.mayContinue(true, 123));
        assertFalse(p.mayControl(true));
    }

    @Test public void onlyVisibleExplicitTransitionCanFinishWithoutGrantingPlay() {
        PlayerWindowPolicy p = new PlayerWindowPolicy();
        assertFalse(p.requestPip(10));
        p.start(); p.resume();
        assertTrue(p.requestPip(100));
        assertFalse(p.requestPip(101));
        assertTrue(p.pause(false, 102));
        assertFalse(p.mayControl(false)); // It may keep playing, but can never start playback.
        assertTrue(p.mayContinue(false, 103));
        assertFalse(p.mayContinue(false, 100 + PlayerWindowPolicy.ENTRY_TIMEOUT_MS));
        assertTrue(p.mayControl(true)); // A real, visible system PiP has its own controls.
        p.clearEntry();
        assertFalse(p.mayContinue(false, 105));
        assertFalse(p.mayControl(false));
    }

    @Test public void pausedPipExpansionKeepsTheSessionUntilResumeOrStopNotControl() {
        PlayerWindowPolicy p = new PlayerWindowPolicy();
        assertFalse(p.beginPipExit(10));
        p.start(); p.resume(); p.requestPip(20); p.pause(true, 22); p.clearEntry();
        assertTrue(p.beginPipExit(100)); // real system PiP=false arrived just before onResume
        assertTrue(p.mayContinue(false, 105)); // retain the original token
        assertFalse(p.mayControl(false)); // never start a paused item during resize
        assertFalse(p.mayContinue(false, 100 + PlayerWindowPolicy.ENTRY_TIMEOUT_MS));
        p.resume();
        assertTrue(p.mayControl(false));
        assertFalse(p.pause(false, 107)); // no stale transition may survive a normal Home
        p.stop();
        assertFalse(p.beginPipExit(109));
    }

    @Test public void refusalDismissalAndNewOwnerErasePendingEntry() {
        PlayerWindowPolicy p = new PlayerWindowPolicy();
        p.start(); p.resume(); p.requestPip(50);
        p.clearEntry();
        assertFalse(p.pause(false, 51));
        p.resume(); p.requestPip(70);
        p.stop();
        assertFalse(p.mayContinue(true, 71));
        p.start(); // different engine or window, prior request is not authority
        assertFalse(p.mayControl(false));
        assertFalse(p.mayContinue(false, 72));
    }

    @Test public void aspectAndVolumeBoundsAreFiniteAndDeviceSpecific() {
        assertEquals(17778, PlayerWindowPolicy.pipNumerator(Double.NaN));
        assertEquals(17778, PlayerWindowPolicy.pipNumerator(0));
        assertEquals(23800, PlayerWindowPolicy.pipNumerator(4.5));
        assertEquals(4200, PlayerWindowPolicy.pipNumerator(0.18));
        assertEquals(5625, PlayerWindowPolicy.pipNumerator(9.0 / 16.0));
        assertEquals(-1, PlayerWindowPolicy.volumeIndex(10, 5, 0.5f));
        assertEquals(-1, PlayerWindowPolicy.volumeIndex(0, 5, Float.NaN));
        assertEquals(4, PlayerWindowPolicy.volumeIndex(4, 17, -10f));
        assertEquals(17, PlayerWindowPolicy.volumeIndex(4, 17, 24f));
        assertEquals(9, PlayerWindowPolicy.volumeIndex(2, 16, 0.5f));
    }
}
