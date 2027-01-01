package app.ladaniwa.kadr

import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.nio.file.Files
import java.nio.file.LinkOption.NOFOLLOW_LINKS
import java.nio.file.NoSuchFileException
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.nio.file.StandardOpenOption.*

internal enum class LanguagePreference(internal val wire: String) {
    SYSTEM("system"), RU("ru"), EN("en");

    fun isRussian(systemIsRussian: Boolean): Boolean =
        this == RU || (this == SYSTEM && systemIsRussian)
}

/**
 * The only durable B1 field is the explicit language override. Playback and picker state belong
 * to the transient host, never this store. The caller supplies Context.noBackupFilesDir and
 * runs these synchronous operations on an ordered I/O worker. All instances in this (single-
 * process) application share the migration/check-and-replace lock.
 */
internal class SafePreferencesStore(directory: File) {
    private val target = directory.toPath().resolve("kadr-preferences")
    private val staging = directory.toPath().resolve("kadr-preferences.next")

    private sealed interface Record {
        data class Current(val language: LanguagePreference) : Record
        object Absent : Record
        object Damaged : Record
        object Newer : Record
        object Unavailable : Record
    }

    fun read(legacyRu: Boolean? = null): LanguagePreference = synchronized(lock) {
        when (val record = inspect()) {
            is Record.Current -> record.language
            Record.Absent -> when (legacyRu) {
                null -> LanguagePreference.SYSTEM
                else -> (if (legacyRu) LanguagePreference.RU else LanguagePreference.EN).also {
                    // Failed migration is retryable: don't delete the legacy preference here.
                    replace(it)
                }
            }
            else -> LanguagePreference.SYSTEM
        }
    }

    /** False means no replacement was committed. An unsupported schema remains untouched. */
    fun save(language: LanguagePreference): Boolean = synchronized(lock) {
        when (inspect()) {
            Record.Newer, Record.Unavailable -> false
            else -> replace(language)
        }
    }

    private fun inspect(): Record = try {
        Files.newInputStream(target, READ, NOFOLLOW_LINKS).use { input ->
            val bytes = ByteArray(MAX_BYTES + 1)
            var size = 0
            while (size < bytes.size) {
                val count = input.read(bytes, size, bytes.size - size)
                if (count < 0) break
                size += count
            }
            val text = String(bytes, 0, size, Charsets.US_ASCII)
            val header = text.substringBefore('\n')
            when {
                // Read just enough to recognize a newer envelope, even with a large body.
                header != HEADER && VERSION.matches(header) -> Record.Newer
                size > MAX_BYTES -> Record.Damaged
                else -> LanguagePreference.entries.firstOrNull { text == encode(it) }
                    ?.let(Record::Current) ?: Record.Damaged
            }
        }
    } catch (_: NoSuchFileException) {
        if (Files.isDirectory(target.parent, NOFOLLOW_LINKS)) Record.Absent else Record.Unavailable
    } catch (_: IOException) {
        Record.Unavailable
    } catch (_: SecurityException) {
        Record.Unavailable
    }

    private fun replace(language: LanguagePreference): Boolean = try {
        // A crash before rename leaves only an ignored staging file. Reuse it rather than
        // leaking a temporary file per launch. Never fall back to truncating the live file.
        FileChannel.open(staging, CREATE, WRITE, TRUNCATE_EXISTING, NOFOLLOW_LINKS).use { channel ->
            val bytes = ByteBuffer.wrap(encode(language).toByteArray(Charsets.US_ASCII))
            while (bytes.hasRemaining()) channel.write(bytes)
            channel.force(true)
        }
        Files.move(staging, target, ATOMIC_MOVE, REPLACE_EXISTING)
        true
    } catch (_: IOException) {
        false
    } catch (_: SecurityException) {
        false
    }

    private companion object {
        val lock = Any()
        const val HEADER = "KADR-PREFS/1"
        val VERSION = Regex("KADR-PREFS/[1-9][0-9]*")
        const val MAX_BYTES = 128
        fun encode(language: LanguagePreference) = "$HEADER\nlanguage=${language.wire}\n"
    }
}
