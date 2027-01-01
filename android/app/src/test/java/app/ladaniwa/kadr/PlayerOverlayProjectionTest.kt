package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test

class PlayerOverlayProjectionTest {
    @Test fun previewAndSeekUseDurationAndNeverInventAnUnknownEnd() {
        assertNull(PlayerTimeline.target(.5f, -1))
        assertNull(PlayerTimeline.target(Float.NaN, 24_000))
        assertNull(PlayerTimeline.target(Float.POSITIVE_INFINITY, 24_000))
        assertEquals(12_000L, PlayerTimeline.target(.5f, 24_000))
        assertEquals(0L, PlayerTimeline.target(-3f, 24_000))
        assertEquals(24_000L, PlayerTimeline.target(2f, 24_000))
        assertEquals(Long.MAX_VALUE, PlayerTimeline.target(1f, Long.MAX_VALUE))
        assertEquals(0f, PlayerTimeline.fraction(15, 0), 0f)
        assertEquals(1f, PlayerTimeline.fraction(25_000, 24_000), 0f)
        assertEquals(.5f, PlayerTimeline.fraction(15_000, 30_000), .0001f)
    }

    @Test fun timeNeverRollsOverAtAnHourOrFabricatesDuration() {
        assertEquals("--:--", PlayerTimeline.clock(-1))
        assertEquals("0:00", PlayerTimeline.clock(1))
        assertEquals("59:59", PlayerTimeline.clock(3_599_999))
        assertEquals("1:00:00", PlayerTimeline.clock(3_600_000))
        assertEquals("103:01:07", PlayerTimeline.clock(370_867_000))
    }
}
