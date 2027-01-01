package app.ladaniwa.kadr

import java.io.*
import java.net.URI
import java.net.URISyntaxException
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.nio.charset.CharacterCodingException
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.NoSuchFileException
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.StandardOpenOption.*
import java.nio.file.attribute.BasicFileAttributes
import java.util.UUID
import java.util.zip.CRC32

/** Native display model; no provider location, media data, permissions or bridge identifier. */
internal data class LibraryItem(
    val id: String,
    val title: String,
    val fileName: String,
    val durationMs: Long,
    val positionMs: Long,
    val lastPlayedMs: Long,
    val favorite: Boolean,
    val sizeBytes: Long? = null
) {
    // Accidentally tracing a UI model must not print names or viewing history.
    override fun toString() = "LibraryItem(<private>)"
}

/** SAF controller input only. Never give this record to Compose, SavedState, diagnostics or the bridge. */
internal class NativeLibraryEntry(val item: LibraryItem, val documentUri: String) {
    override fun toString() = "NativeLibraryEntry(<private>)"
}

/**
 * App-private native metadata in Context.noBackupFilesDir. Call on an ordered I/O worker.
 * Every operation reads the committed generation under the same process-wide lock as writers;
 * a second Activity/store instance cannot accidentally publish an old in-memory snapshot.
 * 3.0.2 has no library to migrate: only a missing file means an empty library. Unknown or
 * malformed schemas are read-only failures; never import transient picker/playback state.
 */
internal class KadrLibraryStore(directory: File) {
    private val target = directory.toPath().resolve("kadr-library")
    private val stage = directory.toPath().resolve("kadr-library.next")

    /** Fresh native-only rows from one committed generation; one disk read for the whole refresh. */
    fun nativeSnapshot(): List<NativeLibraryEntry> = locked { read() }

    fun list(): List<LibraryItem> = locked { read().map { it.item } }
    fun get(id: String): LibraryItem? = locked { read().find { it.item.id == id }?.item }

    // Use only in native SAF code; never hand either the URI or the database to the panel.
    fun documentUri(id: String): String? = locked { read().find { it.item.id == id }?.documentUri }
    fun idForUri(uri: String): String? = locked {
        val key = requireNotNull(documentKey(uri)) { "Invalid document reference" }
        read().find { it.documentUri == key }?.item?.id
    }

    fun importDocument(uri: String, displayName: String?, metadataTitle: String? = null,
                       durationMs: Long = 0, sizeBytes: Long? = null): LibraryItem = locked {
        val key = requireNotNull(documentKey(uri)) { "Invalid document reference" }
        require(durationMs >= 0 && (sizeBytes == null || sizeBytes >= 0)) { "Invalid media metadata" }
        val rows = read()
        rows.find { it.documentUri == key }?.let { return@locked it.item }
        if (rows.size >= MAX_ITEMS) throw IOException("Library capacity reached")
        val fileName = label(displayName).orEmpty()
        val item = LibraryItem(UUID.randomUUID().toString(), label(metadataTitle) ?: fileName,
            fileName, durationMs, 0, 0, false, sizeBytes)
        replace(rows + NativeLibraryEntry(item, key))
        item
    }

    fun rename(id: String, title: String): Boolean {
        val safe = requireNotNull(label(title)) { "Invalid display title" }
        return update(id) { it.copy(title = safe) }
    }

    fun setFavorite(id: String, favorite: Boolean): Boolean = update(id) { it.copy(favorite = favorite) }

    /** Zero duration means unknown. Time is supplied with the sample, not when the worker runs. */
    fun checkpoint(id: String, positionMs: Long, durationMs: Long, playedAtMs: Long,
                   force: Boolean = false): Boolean {
        require(positionMs >= 0 && durationMs >= 0 && playedAtMs > 0) { "Invalid playback sample" }
        return update(id) { old ->
            if (playedAtMs < old.lastPlayedMs ||
                (!force && old.lastPlayedMs != 0L && playedAtMs - old.lastPlayedMs < CHECKPOINT_MS)) old
            else {
                val duration = durationMs.takeIf { it > 0 } ?: old.durationMs
                old.copy(durationMs = duration,
                    positionMs = if (duration == 0L) positionMs else positionMs.coerceAtMost(duration),
                    lastPlayedMs = playedAtMs)
            }
        }
    }

    // A missing row stays missing, even if a delayed player callback arrives after removal.
    private fun update(id: String, transform: (LibraryItem) -> LibraryItem): Boolean = locked {
        val rows = read()
        val index = rows.indexOfFirst { it.item.id == id }
        if (index < 0) return@locked false
        val old = rows[index]
        val item = transform(old.item)
        if (item == old.item) return@locked false
        rows[index] = NativeLibraryEntry(item, old.documentUri)
        replace(rows)
        true
    }

    /** Removes only our private row; the external media document is never opened or modified. */
    fun remove(id: String): Boolean = locked {
        val rows = read()
        if (!rows.removeAll { it.item.id == id }) return@locked false
        replace(rows)
        true
    }

    private inline fun <T> locked(block: () -> T): T = synchronized(lock) {
        try { block() }
        catch (_: SecurityException) { throw IOException("Library storage unavailable") }
        catch (_: UnsupportedOperationException) { throw IOException("Library operation unavailable") }
    }

    private fun read(): MutableList<NativeLibraryEntry> {
        val attrs = try { Files.readAttributes(target, BasicFileAttributes::class.java, NOFOLLOW_LINKS) }
        catch (e: NoSuchFileException) {
            if (Files.isDirectory(target.parent, NOFOLLOW_LINKS)) return mutableListOf()
            throw e
        }
        if (!attrs.isRegularFile || attrs.size() !in 16L..MAX_BYTES.toLong()) damaged()
        val bytes = ByteArray(attrs.size().toInt())
        Files.newInputStream(target, READ, NOFOLLOW_LINKS).use {
            val input = DataInputStream(it)
            input.readFully(bytes)
            if (input.read() != -1) damaged()
        }
        val bodySize = bytes.size - 4
        if (CRC32().apply { update(bytes, 0, bodySize) }.value.toInt() !=
            ByteBuffer.wrap(bytes, bodySize, 4).int) damaged()
        val input = DataInputStream(ByteArrayInputStream(bytes, 0, bodySize))
        if (input.readInt() != MAGIC) damaged()
        if (input.readInt() != VERSION) throw IOException("Unsupported library version")
        val count = input.readInt()
        if (count !in 0..MAX_ITEMS) damaged()
        val rows = ArrayList<NativeLibraryEntry>(count)
        val ids = HashSet<String>()
        val uris = HashSet<String>()
        repeat(count) {
            val id = input.string(36)
            val uri = input.string(MAX_URI_BYTES)
            val title = input.string(MAX_LABEL_BYTES)
            val fileName = input.string(MAX_LABEL_BYTES)
            val duration = input.readLong()
            val position = input.readLong()
            val played = input.readLong()
            val favorite = input.readUnsignedByte()
            val size = input.readLong()
            if (!UUID_FORMAT.matches(id) || !ids.add(id) || documentKey(uri) != uri || !uris.add(uri) ||
                (title.isNotEmpty() && label(title) != title) || (fileName.isNotEmpty() && label(fileName) != fileName) ||
                duration < 0 || position < 0 || (duration > 0 && position > duration) ||
                played < 0 || (played == 0L && position != 0L) || favorite !in 0..1 || size < -1L) damaged()
            rows += NativeLibraryEntry(LibraryItem(id, title, fileName, duration, position, played, favorite == 1,
                size.takeIf { it >= 0L }), uri)
        }
        if (input.available() != 0) damaged()
        return rows
    }

    // Binary envelope: magic/version/count, length-prefixed UTF-8 + fixed scalars, CRC32.
    // Names, 4-byte lengths and declared counts are bounded *before* any dependent allocation.
    private fun DataInputStream.string(limit: Int): String {
        val n = readInt()
        if (n !in 0..limit || n > available()) damaged()
        val bytes = ByteArray(n)
        readFully(bytes)
        return try { Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString() }
        catch (_: CharacterCodingException) { damaged() }
    }

    private fun replace(rows: List<NativeLibraryEntry>) {
        val bytes = ByteArrayOutputStream()
        val out = DataOutputStream(bytes)
        out.writeInt(MAGIC); out.writeInt(VERSION); out.writeInt(rows.size)
        for (row in rows) {
            val item = row.item
            out.string(item.id); out.string(row.documentUri); out.string(item.title); out.string(item.fileName)
            out.writeLong(item.durationMs); out.writeLong(item.positionMs); out.writeLong(item.lastPlayedMs)
            out.writeByte(if (item.favorite) 1 else 0); out.writeLong(item.sizeBytes ?: -1L)
        }
        if (bytes.size() > MAX_BYTES - 4) throw IOException("Library capacity reached")
        val body = bytes.toByteArray()
        val footer = ByteBuffer.allocate(4).putInt(CRC32().apply { update(body) }.value.toInt()).array()
        // Never truncate an existing inode; a torn regular stage can be unlinked safely.
        if (Files.isRegularFile(stage, NOFOLLOW_LINKS)) Files.delete(stage)
        FileChannel.open(stage, CREATE_NEW, WRITE, NOFOLLOW_LINKS).use { channel ->
            for (part in listOf(body, footer)) {
                val buffer = ByteBuffer.wrap(part)
                while (buffer.hasRemaining()) channel.write(buffer)
            }
            channel.force(true)
        }
        Files.move(stage, target, ATOMIC_MOVE, REPLACE_EXISTING)
        // Some API-26 providers disallow directory channels. Rename already committed:
        // never report it as failed (the caller might otherwise roll back its SAF grant).
        try { FileChannel.open(target.parent, READ).use { it.force(true) } }
        catch (_: IOException) { } catch (_: UnsupportedOperationException) { } catch (_: SecurityException) { }
    }

    private fun DataOutputStream.string(value: String) {
        val bytes = value.toByteArray(Charsets.UTF_8)
        writeInt(bytes.size); write(bytes)
    }

    companion object {
        const val MAX_ITEMS = 128
        const val MAX_TITLE_LENGTH = 200
        private const val MAX_LABEL_BYTES = MAX_TITLE_LENGTH * 3
        private const val MAX_URI_BYTES = 4096
        private const val MAX_BYTES = 1024 * 1024
        private const val CHECKPOINT_MS = 15_000L
        private const val VERSION = 1
        private const val MAGIC = 0x4b4c4942 // KLIB
        private val lock = Any() // single-process app, including Activity recreation
        private val UUID_FORMAT = Regex("[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")
        private fun damaged(): Nothing = throw IOException("Damaged library metadata")

        // Never resolve/decode/normalize a provider's opaque path or fold authority case.
        // URI.equals() folds percent escapes and host case; provider identity need not.
        private fun documentKey(raw: String): String? {
            if (raw.length > MAX_URI_BYTES || raw.toByteArray(Charsets.UTF_8).size > MAX_URI_BYTES ||
                !wellFormed(raw)) return null
            val uri = try { URI(raw) } catch (_: URISyntaxException) { return null }
            val authority = uri.rawAuthority ?: return null
            if (!uri.scheme.equals("content", ignoreCase = true) || uri.isOpaque ||
                authority.isBlank() || uri.rawPath.isNullOrEmpty()) return null
            // Android can qualify an authority with a numeric user/profile. Never collapse
            // that prefix: the same provider document ID can belong to different profiles.
            val at = authority.indexOf('@')
            if (at >= 0 && (at == 0 || at == authority.lastIndex || at != authority.lastIndexOf('@') ||
                    !authority.substring(0, at).all { it in '0'..'9' })) return null
            return "content" + raw.substring(uri.scheme.length)
        }

        private fun label(raw: String?): String? {
            if (raw == null || raw.length > MAX_TITLE_LENGTH + 32) return null
            if (!wellFormed(raw) || raw.any {
                    it == '/' || it == '\\' || it.isISOControl() || it == '\u2028' || it == '\u2029' ||
                    it == '\u061c' || it in '\u200e'..'\u200f' || it in '\u202a'..'\u202e' || it in '\u2066'..'\u2069'
                }) return null
            return raw.trim().takeIf { it.isNotEmpty() && it.length <= MAX_TITLE_LENGTH && it != "." && it != ".." }
        }

        private fun wellFormed(s: String): Boolean {
            var i = 0
            while (i < s.length) {
                val c = s[i++]
                if (c.isHighSurrogate()) {
                    if (i == s.length || !s[i++].isLowSurrogate()) return false
                } else if (c.isLowSurrogate()) return false
            }
            return true
        }
    }
}
