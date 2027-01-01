package app.ladaniwa.kadr

import java.util.Locale

/** Derived display data only. No content URI, media descriptor or repository is passed to Compose. */
internal data class LibraryRowUi(
    val id: String,
    val title: String,
    val filename: String,
    val durationMs: Long = 0,
    val positionMs: Long = 0,
    val lastPlayedMs: Long = 0,
    val favorite: Boolean = false,
    val availability: LibraryAvailability = LibraryAvailability.AVAILABLE,
    /** App-created bounded preview JPEG, never the source document or a provider-supplied path. */
    val thumbnailPath: String? = null
) {
    override fun toString() = "LibraryRowUi(<private>)"

    fun label(ru: Boolean): String {
        val name = filename.trim()
        return title.trim().ifEmpty {
            val stem = name.substringBeforeLast('.', name)
            stem.ifBlank { name }.ifEmpty { if (ru) "Видео без названия" else "Untitled video" }
        }
    }
    // Replaying a finished video starts at zero, not at its last frame.
    val canResume: Boolean get() = positionMs > 0 && (durationMs <= 0 || positionMs < durationMs)
    val fraction: Float? get() = if (durationMs > 0 && positionMs > 0)
        (positionMs.toDouble() / durationMs).coerceIn(0.0, 1.0).toFloat() else null
}

internal enum class LibraryAvailability { AVAILABLE, MISSING, UNREADABLE }

internal enum class LibraryFilter(val tag: String, val ru: String, val en: String) {
    ALL("library_all", "Все", "All"),
    HISTORY("library_history", "История", "History"),
    FAVORITES("library_favorites", "Избранное", "Favorites");

    fun select(rows: List<LibraryRowUi>): List<LibraryRowUi> = when (this) {
        ALL -> rows
        HISTORY -> rows.filter { it.lastPlayedMs > 0 }.sortedByDescending { it.lastPlayedMs }
        FAVORITES -> rows.filter { it.favorite }
    }
}

internal fun libraryClock(millis: Long): String {
    val s = millis.coerceAtLeast(0) / 1000
    return if (s >= 3600) String.format(Locale.ROOT, "%d:%02d:%02d", s / 3600, s % 3600 / 60, s % 60)
    else String.format(Locale.ROOT, "%d:%02d", s / 60, s % 60)
}

// Mirrors the bounded display-label contract without giving Compose a repository or a URI.
internal fun validLibraryTitle(name: String): Boolean =
    name.isNotEmpty() && name.length <= 200 && name != "." && name != ".." &&
        name.none { it == '/' || it == '\\' || it.isISOControl() || it == '\u2028' || it == '\u2029' ||
            it == '\u061c' || it in '\u200e'..'\u200f' || it in '\u202a'..'\u202e' || it in '\u2066'..'\u2069' } &&
        Charsets.UTF_8.newEncoder().canEncode(name)
