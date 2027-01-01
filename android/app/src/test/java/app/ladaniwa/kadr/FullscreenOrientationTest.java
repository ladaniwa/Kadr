package app.ladaniwa.kadr;

import java.util.ArrayList;
import java.util.List;
import org.junit.Test;
import static org.junit.Assert.*;

/** The Android adapter supplies the system constants; this state never references a decoder. */
public final class FullscreenOrientationTest {
    @Test public void onlyExplicitToggleRequestsLandscapeAndSecondTapRestoresExactOriginal() {
        for (int previous : new int[]{-1, 1, 2, 4, 6, 10, 14}) {
            FullscreenOrientation p = new FullscreenOrientation();
            List<Integer> changes = new ArrayList<>();
            assertFalse(p.isExplicit());
            assertFalse(p.restore(previous, changes::add));
            assertTrue(changes.isEmpty());
            assertTrue(p.enter(previous, 6, changes::add));
            assertTrue(p.isExplicit());
            assertFalse(p.enter(6, 6, changes::add));
            assertTrue(p.restore(6, changes::add));
            assertFalse(p.isExplicit());
            assertFalse(p.restore(previous, changes::add));
            assertEquals(previous == 6 ? List.of() : List.of(6, previous), changes);
        }
    }
    @Test public void closingCannotOverwriteAnotherWindowOrientationOwner() {
        FullscreenOrientation p = new FullscreenOrientation();
        List<Integer> changes = new ArrayList<>();
        p.enter(14, 6, changes::add);
        p.restore(2, changes::add);
        assertEquals(List.of(6), changes);
        assertFalse(p.isExplicit());
    }
    @Test public void failedRequestDoesNotClaimAnOverride() {
        FullscreenOrientation p = new FullscreenOrientation();
        assertFalse(p.enter(-1, 6, ignored -> {throw new IllegalStateException("unavailable");}));
        assertFalse(p.isExplicit());
    }
}
