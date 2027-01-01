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
        assertFalse(PlayerChromeLayout.splitHeader(336, 180, 4));
        assertTrue(PlayerChromeLayout.splitHeader(335, 180, 4));
        assertFalse(PlayerChromeLayout.showInlineTitle(336, 4));
        assertTrue(PlayerChromeLayout.showInlineTitle(468, 4));
    }
    @Test public void absentCapabilitiesDoNotReserveEmptySlots() {
        assertFalse(PlayerChromeLayout.splitHeader(348, 600, 1));
        assertTrue(PlayerChromeLayout.splitHeader(348, 600, 4));
    }
}
