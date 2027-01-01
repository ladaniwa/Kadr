package app.ladaniwa.kadr

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.AssetFileDescriptor
import android.graphics.Bitmap
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Looper
import android.os.Process
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.system.ErrnoException
import android.system.Os
import android.system.OsConstants
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.nio.file.FileSystemException

/** Native-only: do not log or put these provider values in bridge events, UI state, or crash reports. */
internal class LibraryDocument(
    val uri: Uri, val displayName: String?, val metadataTitle: String?,
    val durationMs: Long, val sizeBytes: Long?, val thumbnailJpeg: ByteArray?
)
internal sealed class DocumentPreparation {
    class Prepared(val document: LibraryDocument, val persistOffered: Boolean) : DocumentPreparation()
    class Failed(val reason: ImportIssue) : DocumentPreparation()
}
internal sealed class DocumentImportResult<out T> {
    class Added<T>(val value: T, val thumbnailJpeg: ByteArray?) : DocumentImportResult<T>()
    class Failed(val reason: ImportIssue) : DocumentImportResult<Nothing>()
}

internal class LibraryDocumentImporter(context: Context) {
    private val app = context.applicationContext
    private val resolver get() = app.contentResolver
    private val covers by lazy { LibraryCoverCache(File(app.cacheDir, "library-covers-v1")) }

    companion object {
        private const val READ = Intent.FLAG_GRANT_READ_URI_PERMISSION
        private const val PERSIST = Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        private val grantLock = Any()
        fun pickerIntent() = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "video/*"
            addFlags(READ or PERSIST)
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false)
            putExtra(Intent.EXTRA_LOCAL_ONLY, true)
        }
    }

    private fun workerOnly() = check(Looper.myLooper() != Looper.getMainLooper()) { "Use the document worker" }
    private fun held(uri: Uri) = resolver.persistedUriPermissions.any { it.uri == uri && it.isReadPermission }
    private fun checkDocument(uri: Uri) {
        // A single document only: not a tree, provider root, virtual file path or arbitrary URI.
        if (uri.scheme != "content" || uri.authority.isNullOrBlank() || uri.toString().length > 8192 ||
            uri.query != null || uri.fragment != null || DocumentsContract.isTreeUri(uri) ||
            !DocumentsContract.isDocumentUri(app, uri)) throw DocumentImportException(ImportIssue.UNSUPPORTED)
        if (app.checkUriPermission(uri, Process.myPid(), Process.myUid(), READ) != PackageManager.PERMISSION_GRANTED)
            throw DocumentImportException(ImportIssue.ACCESS)
    }

    /**
     * Potentially blocking provider inspection; never run on the durable catalogue lane.
     * No grant, index or thumbnail cache mutation is allowed in this phase.
     */
    fun preparePicked(resultCode: Int, data: Intent?): DocumentPreparation {
        workerOnly()
        if (resultCode == Activity.RESULT_CANCELED) return DocumentPreparation.Failed(ImportIssue.CANCELLED)
        if (resultCode != Activity.RESULT_OK || data == null) return DocumentPreparation.Failed(ImportIssue.UNSUPPORTED)
        return try {
            val uri = data.data ?: throw DocumentImportException(ImportIssue.UNSUPPORTED)
            val clip = data.clipData
            if (clip != null && (clip.itemCount != 1 || clip.getItemAt(0).uri != uri))
                throw DocumentImportException(ImportIssue.UNSUPPORTED)
            if (data.flags and READ == 0) throw DocumentImportException(ImportIssue.ACCESS)
            if (data.flags and Intent.FLAG_GRANT_PREFIX_URI_PERMISSION != 0)
                throw DocumentImportException(ImportIssue.UNSUPPORTED)
            checkDocument(uri)
            val offered = data.flags and PERSIST != 0
            if (!offered && !held(uri)) throw DocumentImportException(ImportIssue.NOT_DURABLE)
            DocumentPreparation.Prepared(inspect(uri, true), offered)
        } catch (e: Exception) { DocumentPreparation.Failed(issue(e)) }
    }

    /**
     * Ordered I/O phase. Check document identity/permission again (system permission service,
     * not a call into the document provider). Media inspection is deliberately not repeated here:
     * the file can still disappear later, so explicit playback always probes bytes again.
     * commit must acquire its operation token before the index write, or throw CANCELLED.
     */
    fun <T> commitPrepared(prepared: DocumentPreparation.Prepared, isReferenced: (Uri) -> Boolean,
                           commit: (LibraryDocument) -> T): DocumentImportResult<T> {
        workerOnly()
        return try {
            val doc = prepared.document
            val uri = doc.uri
            val entry = synchronized(grantLock) {
                checkDocument(uri)
                withDocumentGrant(prepared.persistOffered, { held(uri) }, { resolver.takePersistableUriPermission(uri, READ) },
                    { resolver.releasePersistableUriPermission(uri, READ) }, { isReferenced(uri) }) { commit(doc) }
            }
            DocumentImportResult.Added(entry, doc.thumbnailJpeg)
        } catch (e: Exception) { DocumentImportResult.Failed(issue(e)) }
    }

    /** Re-check real readability and a video track on explicit open, including after reboot. */
    fun checkForPlayback(uri: Uri): ImportIssue? {
        workerOnly()
        return try {
            if (!held(uri)) throw DocumentImportException(ImportIssue.ACCESS)
            checkDocument(uri)
            inspect(uri, false)
            null
        } catch (e: Exception) { issue(e) }
    }

    /** Only after the store successfully removed its reference. Never delete or modify the original. */
    fun releaseIfUnreferenced(uri: Uri, isReferenced: (Uri) -> Boolean): Boolean {
        workerOnly()
        return synchronized(grantLock) {
            try {
                if (isReferenced(uri)) false
                else { if (held(uri)) resolver.releasePersistableUriPermission(uri, READ); true }
            } catch (_: Exception) { false }
        }
    }

    fun cacheThumbnail(id: String, jpeg: ByteArray?) { workerOnly(); covers.put(id, jpeg) }
    fun thumbnailFile(id: String): File? { workerOnly(); return covers.get(id) }
    fun deleteThumbnail(id: String) { workerOnly(); covers.remove(id) }

    private fun inspect(uri: Uri, withExtras: Boolean): LibraryDocument {
        val afd = resolver.openAssetFileDescriptor(uri, "r") ?: throw DocumentImportException(ImportIssue.IO)
        return afd.use { source ->
            if (!LibraryImportPolicy.videoMime(resolver.getType(uri))) throw DocumentImportException(ImportIssue.UNSUPPORTED)
            val length = source.length.takeIf { it >= 0L }
            if (length == 0L) throw DocumentImportException(ImportIssue.CORRUPT)
            // The platform extractors need seekable input. Don't spool an unbounded provider pipe.
            try { Os.lseek(source.fileDescriptor, 0, OsConstants.SEEK_CUR) }
            catch (e: ErrnoException) {
                if (e.errno == OsConstants.ESPIPE) throw DocumentImportException(ImportIssue.UNSUPPORTED)
                throw e
            }
            if (source.startOffset != 0L && source.declaredLength < 0L)
                throw DocumentImportException(ImportIssue.UNSUPPORTED)
            val video = videoTrack(source)
            if (!withExtras) return@use LibraryDocument(uri, null, null, video.durationMs, length, null)
            val (name, size) = providerDetails(uri)
            val extras = frameDetails(source, video)
            LibraryDocument(uri, name, extras.title, extras.durationMs ?: video.durationMs, length ?: size, extras.jpeg)
        }
    }

    private class Track(val durationMs: Long, val width: Int, val height: Int, val onlyVideo: Boolean)
    private fun videoTrack(source: AssetFileDescriptor): Track {
        val extractor = MediaExtractor()
        try {
            if (source.declaredLength >= 0) extractor.setDataSource(source.fileDescriptor, source.startOffset, source.declaredLength)
            else extractor.setDataSource(source.fileDescriptor)
            val count = extractor.trackCount
            if (count == 0) throw DocumentImportException(ImportIssue.CORRUPT)
            if (count !in 1..128) throw DocumentImportException(ImportIssue.UNSUPPORTED)
            var first: MediaFormat? = null
            var videos = 0
            for (i in 0 until count) {
                val format = extractor.getTrackFormat(i)
                if (LibraryImportPolicy.videoMime(format.getString(MediaFormat.KEY_MIME))) {
                    videos++
                    if (first == null) first = format
                }
            }
            val f = first ?: throw DocumentImportException(ImportIssue.UNSUPPORTED)
            return Track(if (f.containsKey(MediaFormat.KEY_DURATION)) (f.getLong(MediaFormat.KEY_DURATION)/1000).coerceAtLeast(0) else 0,
                if (f.containsKey(MediaFormat.KEY_WIDTH)) f.getInteger(MediaFormat.KEY_WIDTH) else 0,
                if (f.containsKey(MediaFormat.KEY_HEIGHT)) f.getInteger(MediaFormat.KEY_HEIGHT) else 0, videos == 1)
        } catch (e: DocumentImportException) { throw e }
          catch (e: SecurityException) { throw e }
          catch (e: IOException) {
              if (e.cause is ErrnoException) throw e
              throw DocumentImportException(ImportIssue.CORRUPT)
          } catch (_: RuntimeException) { throw DocumentImportException(ImportIssue.CORRUPT) }
        finally { extractor.release() }
    }

    private fun providerDetails(uri: Uri): Pair<String?, Long?> = try {
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (!c.moveToFirst()) null else {
                val n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val s = c.getColumnIndex(OpenableColumns.SIZE)
                val name = if (n >= 0 && !c.isNull(n)) text(c.getString(n)) else null
                val size = if (s >= 0 && !c.isNull(s)) c.getLong(s).takeIf { it >= 0 } else null
                name to size
            }
        } ?: (null to null)
    } catch (_: Exception) { null to null } // auxiliary details not required for playback

    private fun text(raw: String?): String? = raw?.take(512)?.trim()?.takeUnless {
        it.isBlank() || it.contains("://") || it.startsWith('/') || it.startsWith('\\')
    }

    private class Frame(val title: String? = null, val durationMs: Long? = null, val jpeg: ByteArray? = null)
    private fun frameDetails(source: AssetFileDescriptor, video: Track): Frame {
        val r = MediaMetadataRetriever()
        return try {
            if (source.declaredLength >= 0) r.setDataSource(source.fileDescriptor, source.startOffset, source.declaredLength)
            else r.setDataSource(source.fileDescriptor)
            val title = text(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE))
            val duration = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull()?.takeIf { it > 0 }
            // A second video stream could be selected by the retriever; skip that ambiguous case.
            val jpeg = if (Build.VERSION.SDK_INT >= 27 && video.onlyVideo &&
                LibraryImportPolicy.mayDecodeFrame(Build.VERSION.SDK_INT, video.width, video.height)) {
                try {
                    // Android applies the track rotation and aspect-fits inside these bounds. Don't rotate twice.
                    val w = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
                    val h = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
                    if (!LibraryImportPolicy.mayDecodeFrame(Build.VERSION.SDK_INT, w, h)) null else {
                        val b = r.getScaledFrameAtTime(-1L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, 384, 216)
                        b?.let { try { encode(it) } finally { it.recycle() } }
                    }
                } catch (_: RuntimeException) { null }
            } else null
            Frame(title, duration, jpeg)
        } catch (_: Exception) { Frame() }
        finally { try { r.release() } catch (_: Exception) { /* optional details */ } }
    }

    private fun encode(b: Bitmap): ByteArray? {
        if (b.width !in 1..384 || b.height !in 1..216) return null
        val out = ByteArrayOutputStream()
        if (!b.compress(Bitmap.CompressFormat.JPEG, 75, out) || out.size() !in 1..LibraryImportPolicy.MAX_JPEG) return null
        return out.toByteArray()
    }

    private fun issue(e: Exception): ImportIssue {
        if (e is DocumentImportException) return e.issue
        // Inspect typed OS errors before broad FileNotFound/IOException. Never return exception text to UI.
        var t: Throwable? = e
        repeat(8) {
            val x = t ?: return@repeat
            if (x is ErrnoException) when (x.errno) {
                OsConstants.ENOSPC, OsConstants.EDQUOT -> return ImportIssue.NO_SPACE
                OsConstants.ENOENT, OsConstants.ENOTDIR -> return ImportIssue.MISSING
                OsConstants.EACCES, OsConstants.EPERM -> return ImportIssue.ACCESS
            }
            // Some Java file APIs retain the native errno only in the IOException message.
            if (x is IOException && listOf("ENOSPC", "EDQUOT", "No space left on device", "Disk quota exceeded").any {
                    (x.message?.contains(it, ignoreCase = true) == true) ||
                    (x is FileSystemException && x.reason?.contains(it, ignoreCase = true) == true)
                }) return ImportIssue.NO_SPACE
            t = x.cause
        }
        return when (e) {
            is SecurityException -> ImportIssue.ACCESS
            is FileNotFoundException -> ImportIssue.MISSING
            else -> ImportIssue.IO
        }
    }
}
