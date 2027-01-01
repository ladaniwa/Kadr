package app.ladaniwa.kadr

import kotlin.math.abs

internal enum class PlayerLevel { BRIGHTNESS, VOLUME }
internal data class LevelDrag(val level: PlayerLevel, val delta: Float) {
    // A system-default window attribute (-1) is not a brightness reading.
    fun target(start: Float): Float? {
        if (start !in 0f..1f || !delta.isFinite()) return null
        val minimum = if (level == PlayerLevel.BRIGHTNESS) .05f else 0f
        return (start + delta).coerceIn(minimum, 1f)
    }
}

private fun lane(x: Float, width: Float): PlayerLevel? = when {
    width <= 0f || !width.isFinite() || x !in 0f..width -> null
    x < width / 3f -> PlayerLevel.BRIGHTNESS
    x > width * (2f / 3f) -> PlayerLevel.VOLUME
    else -> null
}

internal object PlayerControlPolicy {
    fun seekTarget(positionMs: Long, durationMs: Long, deltaMs: Long): Long? {
        if (positionMs < 0 || durationMs <= 0) return null
        val start = positionMs.coerceAtMost(durationMs)
        return start + deltaMs.coerceIn(-start, durationMs - start)
    }

    fun doubleTapDelta(
        x: Float, y: Float, x2: Float, y2: Float, width: Float,
        intervalMs: Long, minMs: Long, maxMs: Long, maxDistance: Float
    ): Long? {
        if (intervalMs !in minMs..maxMs || maxDistance <= 0f || !maxDistance.isFinite()) return null
        val dx = x2 - x
        val dy = y2 - y
        val distanceSquared = dx * dx + dy * dy
        if (!distanceSquared.isFinite() || distanceSquared > maxDistance * maxDistance) return null
        val first = lane(x, width) ?: return null
        if (lane(x2, width) != first) return null
        return if (first == PlayerLevel.BRIGHTNESS) -10_000L else 10_000L
    }

    fun mayAutoHide(
        playing: Boolean, controlsVisible: Boolean, locked: Boolean, menuOpen: Boolean,
        scrubbing: Boolean, touchExploration: Boolean
    ) = playing && controlsVisible && !locked && !menuOpen && !scrubbing && !touchExploration

    fun chromeFadeMillis(reduceMotion: Boolean): Int = if (reduceMotion) 0 else 160
}

/** One down-to-all-up contact group. Never reinterpret a committed pan as a pinch or tap. */
internal class PlayerSurfaceStroke(
    private val startX: Float, private val startY: Float,
    private val width: Float, private val height: Float, private val slop: Float
) {
    private enum class Mode { POSSIBLE_TAP, LEVEL, PINCH, FINISHED }
    private var mode = if (width > 0f && height > 0f && slop > 0f &&
        startX in 0f..width && startY in 0f..height) Mode.POSSIBLE_TAP else Mode.FINISHED
    private val level = lane(startX, width)
    private var initialSpan = 0f
    private var smallId = 0L
    private var largeId = 0L

    fun cancel() { mode = Mode.FINISHED }

    fun isTap(elapsedMs: Long, longPressMs: Long): Boolean =
        mode == Mode.POSSIBLE_TAP && elapsedMs >= 0 && elapsedMs < longPressMs

    fun move(x: Float, y: Float): LevelDrag? {
        if (!x.isFinite() || !y.isFinite() || mode == Mode.PINCH) cancel()
        if (mode == Mode.FINISHED) return null
        val dx = x - startX
        val dy = y - startY
        if (mode == Mode.POSSIBLE_TAP) {
            if (x !in 0f..width || y !in 0f..height) { cancel(); return null }
            if (dx * dx + dy * dy <= slop * slop) return null
            // Horizontal or ambiguous diagonal movement never becomes a tap or a later level drag.
            if (level == null || abs(dy) < abs(dx) * 1.35f) { cancel(); return null }
            mode = Mode.LEVEL
        }
        return level?.let { LevelDrag(it, -dy / (.8f * height)) }
    }

    /** null until deliberate zoom, then true = crop, false = fit. Never morph video aspect ratio. */
    fun pinch(id1: Long, id2: Long, span: Float): Boolean? {
        if (mode == Mode.FINISHED) return null
        if (mode == Mode.LEVEL || id1 == id2 || !span.isFinite() || span <= 0f) {
            cancel()
            return null
        }
        val small = minOf(id1, id2)
        val large = maxOf(id1, id2)
        if (mode == Mode.POSSIBLE_TAP) {
            mode = Mode.PINCH
            initialSpan = span
            smallId = small
            largeId = large
            return null
        }
        if (small != smallId || large != largeId) { cancel(); return null }
        if (abs(span - initialSpan) < 2f * slop) return null
        val ratio = span / initialSpan
        val crop = when {
            ratio >= 1.18f -> true
            ratio <= 1f / 1.18f -> false
            else -> return null
        }
        cancel() // one discrete zoom change per gesture, even across a rebound
        return crop
    }
}
