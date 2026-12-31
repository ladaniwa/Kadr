package app.ladaniwa.kadr

import java.util.Locale
import kotlin.math.roundToLong

// Pure policy: only a readable document returned by the native system picker
// whose provider identifies it as a concrete video type. No extension guessing.
internal fun acceptsVideoDocument(
    scheme: String?, authority: String?, document: Boolean, mime: String?, readable: Boolean
): Boolean {
    val type = mime?.lowercase(Locale.ROOT) ?: return false
    return scheme == "content" && !authority.isNullOrBlank() && document && readable &&
        type.startsWith("video/") && type.length > 6 && '*' !in type
}

internal fun timelineMaximum(duration: Long): Int =
    duration.coerceIn(0L, Int.MAX_VALUE.toLong()).toInt()

// Normal videos retain millisecond precision; exceptionally long durations
// scale into SeekBar's Int range instead of overflowing.
internal fun progressForPosition(position: Long, duration: Long): Int {
    if (duration <= 0L) return 0
    val max = timelineMaximum(duration)
    val bounded = position.coerceIn(0L, duration)
    return if (duration <= Int.MAX_VALUE) bounded.toInt()
        else (bounded.toDouble() / duration * max).roundToLong().coerceIn(0L, max.toLong()).toInt()
}

internal fun positionForProgress(progress: Int, duration: Long): Long {
    if (duration <= 0L) return 0L
    val max = timelineMaximum(duration)
    val bounded = progress.coerceIn(0, max)
    return if (duration <= Int.MAX_VALUE) bounded.toLong()
        else (bounded.toDouble() / max * duration).roundToLong().coerceIn(0L, duration)
}

internal fun seekPosition(position: Long, delta: Long, duration: Long): Long {
    if (duration <= 0L) return 0L
    val bounded = position.coerceIn(0L, duration)
    return bounded + delta.coerceIn(-bounded, duration - bounded)
}

private const val DEFAULT_ASPECT = 16.0 / 9.0

internal fun videoAspect(width: Int, height: Int, pixelRatio: Float): Double {
    if (width <= 0 || height <= 0 || !pixelRatio.isFinite() || pixelRatio <= 0f) return DEFAULT_ASPECT
    return width.toDouble() / height * pixelRatio
}

internal fun fittedVideo(width: Int, height: Int, aspect: Double): Pair<Int, Int> {
    if (width <= 0 || height <= 0) return 0 to 0
    val ratio = aspect.takeIf { it.isFinite() && it > 0.0 } ?: DEFAULT_ASPECT
    return if (width.toDouble() / height <= ratio)
        width to (width / ratio).roundToLong().coerceIn(1L, height.toLong()).toInt()
    else (height * ratio).roundToLong().coerceIn(1L, width.toLong()).toInt() to height
}
