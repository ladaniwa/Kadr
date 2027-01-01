package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test

class RemotePlaybackMetricsTest {
    @Test fun startupReadinessAndFirstPlaybackAreSeparateAndInitialWaitIsNotAStall() {
        val m = RemotePlaybackMetrics(100)
        m.observe(120, true, false, true)
        m.firstFrame(480)
        m.observe(650, true, true, false)
        val s = m.snapshot(1_150, 42)
        assertEquals(380L, s.firstFrameMs)
        assertEquals(550L, s.firstPlaybackMs)
        assertEquals(0, s.stallCount)
        assertEquals(0L, s.stallMs)
        assertEquals(500L, s.playingMs)
        assertEquals(42L, s.mediaBytes)
    }
    @Test fun interruptionCountsOnlyAfterActualPlaybackAndNotWhileUserPaused() {
        val m = RemotePlaybackMetrics(0)
        m.observe(100, true, true, false)
        m.observe(400, true, false, true)
        m.observe(550, true, false, true)
        assertEquals(1, m.snapshot(600, 100).stallCount)
        assertEquals(200L, m.snapshot(600, 100).stallMs)
        m.observe(700, false, false, true)
        m.observe(900, false, false, false)
        m.observe(1000, true, false, true)
        m.observe(1200, true, true, false)
        m.observe(1300, true, false, true)
        m.observe(1450, true, true, false)
        val s = m.snapshot(1500, 80)
        assertEquals(2, s.stallCount)
        assertEquals(450L, s.stallMs)
        assertEquals(450L, s.playingMs)
        assertEquals(100L, s.mediaBytes)
    }
    @Test fun repeatedCallbacksCannotResetFirstFrameOrExtendFinishedSession() {
        val m = RemotePlaybackMetrics(100)
        m.firstFrame(200); m.firstFrame(300)
        m.observe(400, true, true, false)
        m.observe(300, true, true, false) // stale monotonic observation ignored
        val last = m.finish(700, 12)
        m.observe(900, true, false, true)
        m.firstFrame(1200)
        assertEquals(last, m.snapshot(1400, 999))
        assertEquals(last, m.finish(1500, 1000))
        assertEquals(100L, last.firstFrameMs)
        assertEquals(300L, last.firstPlaybackMs)
        assertEquals(300L, last.playingMs)
    }
    @Test fun explicitSeekDoesNotBecomeANetworkStall() {
        val m=RemotePlaybackMetrics(0)
        m.observe(100,true,true,false)
        m.userSeeking(200)
        m.observe(210,true,false,true)
        m.observe(500,true,false,true)
        m.observe(600,true,true,false)
        m.observe(700,true,false,true)
        assertEquals(1,m.snapshot(800, 0).stallCount)
        assertEquals(100L,m.snapshot(800, 0).stallMs)
    }
    @Test fun missingMeasurementsRemainUnknownAndInvalidByteCounterNeverInventsTraffic() {
        val s=RemotePlaybackMetrics(100).snapshot(200,-1)
        assertNull(s.firstFrameMs); assertNull(s.firstPlaybackMs)
        assertEquals(0L,s.mediaBytes)
        assertEquals(0L,s.playingMs)
    }
}
