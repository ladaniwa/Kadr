package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test

class LocalVideoTest {
    @Test fun onlyReadableVideoDocumentsAreAccepted() {
        assertTrue(acceptsVideoDocument("content", "media", true, "video/mp4", true))
        assertTrue(acceptsVideoDocument("content", "media", true, "VIDEO/QUICKTIME", true))
        assertFalse(acceptsVideoDocument("file", "media", true, "video/mp4", true))
        assertFalse(acceptsVideoDocument("https", "media", true, "video/mp4", true))
        assertFalse(acceptsVideoDocument("content", "", true, "video/mp4", true))
        assertFalse(acceptsVideoDocument("content", "media", false, "video/mp4", true))
        assertFalse(acceptsVideoDocument("content", "media", true, "video/mp4", false))
        assertFalse(acceptsVideoDocument("content", "media", true, "application/octet-stream", true))
        assertFalse(acceptsVideoDocument("content", "media", true, "video/", true))
        assertFalse(acceptsVideoDocument("content", "media", true, "video/*", true))
        assertFalse(acceptsVideoDocument("content", "media", true, null, true))
    }

    @Test fun timelineIsBoundedAndHandlesLongOrUnknownDuration() {
        assertEquals(24000, timelineMaximum(24000))
        assertEquals(6000L, positionForProgress(6000, 24000))
        assertEquals(0, timelineMaximum(-1))
        assertEquals(0, progressForPosition(999, -1))
        assertEquals(0L, positionForProgress(1000, -1))
        val longVideo = 6_000_000_000L
        val midpoint = progressForPosition(longVideo / 2, longVideo)
        assertEquals(Int.MAX_VALUE, timelineMaximum(longVideo))
        assertTrue(kotlin.math.abs(positionForProgress(midpoint, longVideo) - longVideo / 2) < 4)
        assertEquals(longVideo, positionForProgress(Int.MAX_VALUE, longVideo))
        assertEquals(24000L, seekPosition(23000, 10000, 24000))
        assertEquals(0L, seekPosition(1000, -10000, 24000))
        assertEquals(0L, seekPosition(123, 10000, -1))
        assertEquals(Long.MAX_VALUE, seekPosition(Long.MAX_VALUE - 3, 10000, Long.MAX_VALUE))
    }

    @Test fun aspectFitRespectsActualPixelAspect() {
        assertEquals(400 to 225, fittedVideo(400, 400, 16.0 / 9.0))
        assertEquals(225 to 400, fittedVideo(400, 400, 9.0 / 16.0))
        assertEquals(0 to 0, fittedVideo(0, 400, 16.0 / 9.0))
        assertEquals(400 to 225, fittedVideo(400, 400, Double.NaN))
        assertEquals(9.0 / 16.0, videoAspect(720, 1280, 1f), 0.0001)
        assertEquals(16.0 / 9.0, videoAspect(720, 480, 32f / 27), 0.0001)
        assertEquals(16.0 / 9.0, videoAspect(0, 0, 1f), 0.0001)
    }
}
