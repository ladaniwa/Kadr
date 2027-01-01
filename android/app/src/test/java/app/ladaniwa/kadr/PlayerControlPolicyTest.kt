package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test

class PlayerControlPolicyTest {
    private fun stroke(x: Float = 50f) = PlayerSurfaceStroke(x, 100f, 300f, 200f, 8f)

    @Test fun seekNeedsARealTimelineAndNeverWraps() {
        assertNull(PlayerControlPolicy.seekTarget(0, -9223372036854775807L, 10_000))
        assertNull(PlayerControlPolicy.seekTarget(0, 0, 10_000))
        assertNull(PlayerControlPolicy.seekTarget(-1, 50_000, 10_000))
        assertEquals(0L, PlayerControlPolicy.seekTarget(2000, 20_000, -10_000))
        assertEquals(20_000L, PlayerControlPolicy.seekTarget(18_000, 20_000, 10_000))
        assertEquals(13_000L, PlayerControlPolicy.seekTarget(3000, 20_000, 10_000))
        assertEquals(Long.MAX_VALUE, PlayerControlPolicy.seekTarget(123, Long.MAX_VALUE, Long.MAX_VALUE))
        assertEquals(0L, PlayerControlPolicy.seekTarget(Long.MAX_VALUE, Long.MAX_VALUE, Long.MIN_VALUE))
    }

    @Test fun nearbyTapsMustStartOnTheSameOuterThirdAndWithinPlatformInterval() {
        fun seek(x: Float, x2: Float, time: Long = 100, y2: Float = 10f) =
            PlayerControlPolicy.doubleTapDelta(x, 10f, x2, y2, 300f, time, 40, 300, 40f)
        assertEquals(-10_000L, seek(50f, 60f))
        assertEquals(10_000L, seek(245f, 250f))
        assertNull(seek(149f, 150f))        // center
        assertNull(seek(95f, 105f))         // crossing thirds, even if nearby
        assertNull(seek(50f, 250f))         // opposite sides
        assertNull(seek(50f, 55f, y2 = 100f))
        assertNull(seek(50f, 155f))
        assertNull(seek(50f, 52f, time = 10))
        assertNull(seek(50f, 52f, time = 301))
    }

    @Test fun smallMotionIsATapButStationaryLongHoldIsNot() {
        val s = stroke()
        assertNull(s.move(52f, 97f))
        assertTrue(s.isTap(0, 500))
        assertTrue(s.isTap(499, 500))
        assertFalse(s.isTap(500, 500))
        s.cancel()
        assertFalse(s.isTap(100, 500))
    }

    @Test fun intentionalVerticalDragUsesInitialLaneAndFullSurfaceHeight() {
        val left = stroke()
        assertEquals(LevelDrag(PlayerLevel.BRIGHTNESS, .5f), left.move(54f, 20f))
        assertEquals(LevelDrag(PlayerLevel.BRIGHTNESS, -.5f), left.move(250f, 180f))
        assertFalse(left.isTap(70, 500))
        val right = stroke(250f)
        assertEquals(LevelDrag(PlayerLevel.VOLUME, .5f), right.move(253f, 20f))
        assertNull(right.pinch(1, 2, 100f))
        assertNull(right.pinch(1, 2, 170f)) // can't change adjustments midgesture
    }

    @Test fun centralHorizontalAndDiagonalSwipesDontAdjustOrTurnIntoTaps() {
        for ((x, endX, endY) in listOf(Triple(150f, 150f, 50f), Triple(35f, 75f, 94f), Triple(35f, 65f, 70f))) {
            val s = stroke(x)
            assertNull(s.move(endX, endY))
            assertNull(s.move(x, 0f))       // no late reinterpretation
            assertFalse(s.isTap(75, 500))
        }
    }

    @Test fun outsideBoundsAndInvalidGeometryNeverTriggerATap() {
        val s = stroke(2f)
        s.move(-1f, 100f)
        assertFalse(s.isTap(20, 500))
        val empty = PlayerSurfaceStroke(1f, 1f, 0f, 0f, 8f)
        assertNull(empty.move(1f, 100f))
        assertFalse(empty.isTap(30, 500))
    }

    @Test fun levelsAreClampedWindowNeverBlackAndVolumeNeverBoosted() {
        assertEquals(1f, LevelDrag(PlayerLevel.BRIGHTNESS, .8f).target(.9f)!!, 0f)
        assertEquals(.05f, LevelDrag(PlayerLevel.BRIGHTNESS, -.8f).target(.2f)!!, 0f)
        assertEquals(0f, LevelDrag(PlayerLevel.VOLUME, -1f).target(.4f)!!, 0f)
        assertEquals(1f, LevelDrag(PlayerLevel.VOLUME, 1f).target(.4f)!!, 0f)
        assertNull(LevelDrag(PlayerLevel.VOLUME, 1f).target(Float.NaN))
        assertNull(LevelDrag(PlayerLevel.BRIGHTNESS, .8f).target(-1f)) // OS "use default" is not a measured level
    }

    @Test fun pinchRequiresAnIntentionalChangeAndEmitsOneFitOrCropPerGesture() {
        val out = stroke()
        assertNull(out.pinch(1, 2, 100f))
        assertNull(out.pinch(2, 1, 108f))  // stable when pointer order changes
        assertEquals(true, out.pinch(1, 2, 123f))
        assertNull(out.pinch(1, 2, 75f))
        assertNull(out.move(0f, 0f))
        assertFalse(out.isTap(60, 500))
        val inward = stroke()
        inward.pinch(4, 5, 100f)
        assertEquals(false, inward.pinch(4, 5, 78f))
        val tiny = stroke()
        tiny.pinch(1, 2, 5f)
        assertNull(tiny.pinch(1, 2, 9f))  // large ratio, tiny movement
    }

    @Test fun pinchCannotRestartAfterLiftingReplacingOrAddingAFinger() {
        val lifted = stroke()
        lifted.pinch(1, 2, 100f)
        assertNull(lifted.move(50f, 100f))
        assertNull(lifted.pinch(1, 3, 150f))
        assertFalse(lifted.isTap(50, 500))
        val replaced = stroke()
        replaced.pinch(1, 2, 100f)
        assertNull(replaced.pinch(1, 3, 200f))
        assertNull(replaced.pinch(1, 2, 150f))
        val cancelled = stroke()
        cancelled.cancel()
        assertNull(cancelled.pinch(1, 2, 100f))
        assertNull(cancelled.pinch(1, 2, 200f))
    }

    @Test fun onlyVisibleUnobstructedPlayingControlsMayAutoHide() {
        fun may(playing: Boolean = true, visible: Boolean = true, locked: Boolean = false,
                menu: Boolean = false, scrub: Boolean = false, talkBack: Boolean = false) =
            PlayerControlPolicy.mayAutoHide(playing, visible, locked, menu, scrub, talkBack)
        assertTrue(may())
        assertFalse(may(playing = false))
        assertFalse(may(visible = false))
        assertFalse(may(locked = true))
        assertFalse(may(menu = true))
        assertFalse(may(scrub = true))
        assertFalse(may(talkBack = true))
    }

    @Test fun reducedMotionUsesInstantChromeChange() {
        assertEquals(0, PlayerControlPolicy.chromeFadeMillis(true))
        assertTrue(PlayerControlPolicy.chromeFadeMillis(false) in 1..200)
    }
}
