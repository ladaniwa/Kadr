package app.ladaniwa.kadr

/** Measured for one native remote viewing only. Never contains URL, account or device data. */
internal data class RemotePlaybackStats(
    val firstFrameMs: Long?,
    val firstPlaybackMs: Long?,
    val stallCount: Int,
    val stallMs: Long,
    val playingMs: Long,
    val mediaBytes: Long
)

/** Called by the owner on the main thread with elapsedRealtime, not the wall clock. */
internal class RemotePlaybackMetrics(private val startClockMs: Long) {
    private enum class Mode { IDLE, PLAYING, BUFFERING_AFTER_PLAY }
    private var mode = Mode.IDLE
    private var at = startClockMs
    private var frame: Long? = null
    private var playback: Long? = null
    private var stalls = 0
    private var stalled = 0L
    private var played = 0L
    private var bytes = 0L
    private var sealed: RemotePlaybackStats? = null

    fun firstFrame(nowMs: Long) {
        if (sealed == null && frame == null && nowMs >= startClockMs) frame = nowMs - startClockMs
    }

    private fun advance(nowMs: Long) {
        val elapsed = (nowMs - at).coerceAtLeast(0L)
        when (mode) {
            Mode.PLAYING -> played += elapsed
            Mode.BUFFERING_AFTER_PLAY -> stalled += elapsed
            Mode.IDLE -> Unit
        }
        at = maxOf(at, nowMs)
    }

    fun observe(nowMs: Long, playWhenReady: Boolean, isPlaying: Boolean, buffering: Boolean) {
        if (sealed != null || nowMs < at) return
        val prior = mode
        advance(nowMs)
        mode = when {
            !playWhenReady -> Mode.IDLE
            isPlaying -> {
                if (playback == null) playback = nowMs - startClockMs
                Mode.PLAYING
            }
            buffering && prior != Mode.IDLE -> {
                if (prior != Mode.BUFFERING_AFTER_PLAY) stalls++
                Mode.BUFFERING_AFTER_PLAY
            }
            else -> Mode.IDLE
        }
    }

    /** Discontinuities initiated by the viewer are not a network stall. */
    fun userSeeking(nowMs: Long) {
        if (sealed != null || nowMs < at) return
        advance(nowMs)
        mode = Mode.IDLE
    }

    fun snapshot(nowMs: Long, mediaBytes: Long): RemotePlaybackStats {
        sealed?.let { return it }
        bytes = maxOf(bytes, mediaBytes)
        val pending = (nowMs - at).coerceAtLeast(0L)
        return RemotePlaybackStats(frame, playback, stalls,
            stalled + if (mode == Mode.BUFFERING_AFTER_PLAY) pending else 0L,
            played + if (mode == Mode.PLAYING) pending else 0L, bytes)
    }

    fun finish(nowMs: Long, mediaBytes: Long): RemotePlaybackStats =
        sealed ?: snapshot(nowMs, mediaBytes).also { sealed = it }
}
