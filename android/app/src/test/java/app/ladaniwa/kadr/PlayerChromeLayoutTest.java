package app.ladaniwa.kadr;

import org.junit.Test;
import static org.junit.Assert.*;

/** The caller passes usable width after the real cutout/navigation insets and content margins. */
public final class PlayerChromeLayoutTest {
    @Test public void compactPhoneKeepsTitleAndAllActionsWithoutNarrowingTargets() {
        assertTrue(PlayerChromeLayout.splitHeader(320, 600, 4));
        assertTrue(PlayerChromeLayout.splitHeader(256, 540, 4));
        assertFalse(PlayerChromeLayout.splitHeader(640, 300, 4));
        assertEquals(48, PlayerChromeLayout.TARGET_DP);
    }
    @Test public void shortLandscapeDropsTitleBeforeItWouldHideAnAction() {
        // The fullscreen toggle now lives beside the timeline, so the
        // upper chrome is Back and More plus four supported actions.
        assertFalse(PlayerChromeLayout.splitHeader(288, 180, 4));
        assertTrue(PlayerChromeLayout.splitHeader(287, 180, 4));
        assertFalse(PlayerChromeLayout.showInlineTitle(288, 4));
        assertTrue(PlayerChromeLayout.showInlineTitle(404, 4));
    }
    @Test public void compactLandscapeHasRoomForTransportAfterMovingFullscreenOutOfHeader() {
        assertFalse(PlayerChromeLayout.splitHeader(320, 180, 4));
        assertFalse(PlayerChromeLayout.showInlineTitle(320, 4));
    }
    @Test public void absentCapabilitiesDoNotReserveEmptySlots() {
        assertFalse(PlayerChromeLayout.splitHeader(348, 600, 1));
        assertTrue(PlayerChromeLayout.splitHeader(348, 600, 4));
    }
    @Test public void shortTimelinePreservesSeparateAccessibilityTargets() {
        assertTrue(PlayerChromeLayout.TIMELINE_ACTION_GAP_DP > 10);
        assertFalse(PlayerChromeLayout.inlineTimelineTime(299, 180));
        assertTrue(PlayerChromeLayout.inlineTimelineTime(300, 180));
        assertFalse(PlayerChromeLayout.inlineTimelineTime(500, 260));
    }
}
