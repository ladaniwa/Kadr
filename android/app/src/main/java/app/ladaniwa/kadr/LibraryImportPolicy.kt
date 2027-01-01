package app.ladaniwa.kadr

import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.concurrent.Executor
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.SynchronousQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

internal enum class ImportIssue { CANCELLED, UNSUPPORTED, ACCESS, NOT_DURABLE, MISSING, CORRUPT, NO_SPACE, IO, BUSY }
internal class DocumentImportException(val issue: ImportIssue) : IOException(issue.name)

internal object LibraryImportPolicy {
    const val MAX_JPEG = 64 * 1024
    // Restrict the subtype to RFC 6838 restricted-name characters; do not trust a filename suffix.
    private val video = Regex("video/[a-z0-9][a-z0-9!#$&^_.+\\-]{0,126}", RegexOption.IGNORE_CASE)
    fun videoMime(type: String?) = type != null && type.length in 7..133 && video.matches(type)
    // Even a 'scaled' frame may create a native intermediate at source resolution.
    // Never use the unscaled API on 26. Skip oversized/unknown sources instead.
    fun mayDecodeFrame(sdk: Int, w: Int, h: Int) = sdk >= 27 && w in 1..4096 && h in 1..4096 &&
        w.toLong() * h <= 1920L * 1080L
}

/** No provider job may occupy the ordered catalogue lane; no queued retries or Activity-owned pool. */
internal fun newImportProbeExecutor() = ThreadPoolExecutor(
    0, 2, 30L, TimeUnit.SECONDS, SynchronousQueue<Runnable>(), { job ->
        Thread(job, "Kadr import probe").apply { isDaemon = true }
    }
)

/** Cancellation does not assume a provider supports interruption. Suppress the late result instead. */
internal fun <T> Executor.executeImport(ticket: LibraryOperation, inspect: () -> T, complete: (T) -> Unit): Boolean {
    if (!ticket.waiting) return false
    return try {
        execute {
            if (ticket.waiting) {
                val result = inspect()
                if (ticket.waiting) complete(result)
            }
        }
        true
    } catch (_: RejectedExecutionException) { false }
}

/**
 * Called inside the importer's process-wide critical section, shared with removal cleanup.
 * A failed or ambiguous index check never permits revoking a read right. A killed process
 * between taking the grant and writing the index can leave an unused app grant; don't
 * "repair" that by blindly releasing this package's other persisted permissions.
 */
internal inline fun <T> withDocumentGrant(
    offered: Boolean, persisted: () -> Boolean, take: () -> Unit, release: () -> Unit,
    referenced: () -> Boolean, commit: () -> T
): T {
    if (persisted()) return commit()
    if (!offered) throw DocumentImportException(ImportIssue.NOT_DURABLE)
    var committed = false
    try {
        try { take() } catch (_: SecurityException) { throw DocumentImportException(ImportIssue.NOT_DURABLE) }
        if (!persisted()) throw DocumentImportException(ImportIssue.NOT_DURABLE)
        return commit().also { committed = true }
    } finally {
        if (!committed) {
            try { if (persisted() && !referenced()) release() } catch (_: Exception) { /* uncertain ownership */ }
        }
    }
}

/** Optional, evictable app-private derivatives. The supplied ID is never a path or a provider filename. */
internal class LibraryCoverCache(private val dir: File) {
    private val opaqueId = Regex("[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")
    private fun target(id: String) = if (id.length == 36 && opaqueId.matches(id)) File(dir, "$id.jpg") else null
    fun get(id: String): File? = target(id)?.takeIf { it.isFile && it.length() in 1L..LibraryImportPolicy.MAX_JPEG.toLong() }
    fun remove(id: String) { target(id)?.delete() }
    fun put(id: String, jpeg: ByteArray?) {
        val final = target(id) ?: return
        if (jpeg == null || jpeg.size !in 4..LibraryImportPolicy.MAX_JPEG ||
            jpeg[0] != 0xff.toByte() || jpeg[1] != 0xd8.toByte() ||
            jpeg[jpeg.lastIndex-1] != 0xff.toByte() || jpeg.last() != 0xd9.toByte()) return
        var tmp: File? = null
        try {
            if (!dir.isDirectory && !dir.mkdirs() && !dir.isDirectory) return
            tmp = File.createTempFile("cover-", ".tmp", dir)
            tmp.writeBytes(jpeg)
            Files.move(tmp.toPath(), final.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        } catch (_: IOException) { /* derivative unavailable; previous complete cover remains */ }
          catch (_: SecurityException) { /* original is untouched */ }
        finally { tmp?.delete() }
    }
}
