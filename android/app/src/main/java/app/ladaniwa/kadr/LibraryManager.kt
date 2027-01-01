package app.ladaniwa.kadr

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.lifecycle.LiveData
import androidx.lifecycle.MutableLiveData
import java.lang.ref.WeakReference
import java.util.concurrent.Executors

internal data class Catalog(
    val rows:List<LibraryRowUi> = emptyList(),
    val loading:Boolean=true,
    val damaged:Boolean=false,
    val importing:Boolean=false,
    val duplicate:Boolean?=null,
    val issue:ImportIssue?=null
)

// One ordered lane across old and new models. Store reads, grants, commits and
// cleanup share this order, including final samples from a finishing Activity.
// Potentially hung provider calls stay on bounded probe workers, never here.
internal class LibraryManager(private val app:Context) {
    private companion object {
        val io=Executors.newSingleThreadExecutor()
        val importProbes=newImportProbeExecutor()
        val removals=java.util.concurrent.atomic.AtomicLong()
    }
    private val main=Handler(Looper.getMainLooper())
    private val store by lazy { KadrLibraryStore(app.noBackupFilesDir) }
    private val importer by lazy { LibraryDocumentImporter(app) }
    private val updates=MutableLiveData(Catalog())
    val changes:LiveData<Catalog> get()=updates
    val current get()=checkNotNull(updates.value)
    private var importing:LibraryOperation?=null
    private var opening:LibraryOperation?=null
    private var probeIssue:ImportIssue?=null
    private var closed=false
    private var refreshing=false
    private val failedAccess=mutableMapOf<String,LibraryAvailability>()

    private fun publish(action:()->Unit) {
        main.post { if(!closed) action() }
    }
    fun clearNotice() {
        if(!closed && (current.issue!=null || current.duplicate!=null)) updates.value=current.copy(issue=null,duplicate=null)
    }
    private fun failure(issue:ImportIssue) {
        updates.value=current.copy(issue=issue)
    }
    private fun referenced(uri:Uri)=store.idForUri(uri.toString())!=null

    private fun readGrants()=app.contentResolver.persistedUriPermissions
        .filter { it.isReadPermission }.map { it.uri }.toSet()

    private fun row(item:LibraryItem,access:LibraryAvailability):LibraryRowUi {
        val path=try { importer.thumbnailFile(item.id)?.absolutePath } catch(_:Exception) { null }
        return LibraryRowUi(item.id,item.title,item.fileName,item.durationMs,item.positionMs,
            item.lastPlayedMs,item.favorite,access,path)
    }

    fun refresh() {
        if(closed || refreshing || importing!=null) return
        refreshing=true
        io.execute {
            try {
                val items=store.nativeSnapshot()
                val grants=try {
                    readGrants()
                } catch(_:Exception) { emptySet() }
                // No provider calls per row. AVAILABLE means a read grant
                // exists. Actual bytes and tracks are probed only on demand.
                val rows=items.map { entry ->
                    row(entry.item,if(Uri.parse(entry.documentUri) in grants)
                        LibraryAvailability.AVAILABLE else LibraryAvailability.UNREADABLE)
                }
                publish {
                    refreshing=false
                    failedAccess.keys.retainAll(rows.map { it.id }.toSet())
                    updates.value=current.copy(rows=rows.map { row ->
                        failedAccess[row.id]?.let { row.copy(availability=it) } ?: row
                    },loading=false,damaged=false)
                }
            } catch(_:Exception) {
                publish {
                    refreshing=false
                    updates.value=current.copy(loading=false,damaged=true)
                }
            }
        }
    }

    fun importPicked(code:Int,data:Intent?) {
        if(closed || importing!=null || current.damaged) return
        if(code==Activity.RESULT_CANCELED) {
            clearNotice()
            return
        }
        // Activity results may be redelivered before onResume after process death.
        if(current.loading) refresh()
        val ticket=LibraryOperation()
        importing=ticket
        updates.value=current.copy(importing=true,issue=null,duplicate=null)
        // A cancelled, unresponsive provider must not retain a ViewModel/Activity or
        // prevent a retry. This executor is process-wide and admits at most two probes.
        val probe=importer
        val owner=WeakReference(this)
        val admitted=importProbes.executeImport(ticket, { probe.preparePicked(code,data) }) { prepared ->
            owner.get()?.prepared(ticket,prepared)
        }
        if(!admitted) {
            ticket.cancel()
            importing=null
            updates.value=current.copy(importing=false,issue=ImportIssue.BUSY)
        }
    }

    // The callback may run after Cancel, Activity/VM disposal or another picker.
    // Only an active ticket may enter the ordered lane; it must still win beginCommit().
    private fun prepared(ticket:LibraryOperation,prepared:DocumentPreparation) {
        if(!ticket.waiting) return
        if(prepared is DocumentPreparation.Failed) {
            finishImportFailure(ticket,prepared.reason)
            return
        }
        check(prepared is DocumentPreparation.Prepared)
        io.execute {
            if(!ticket.waiting) return@execute
            var duplicate=false
            val result=try {
                importer.commitPrepared(prepared,::referenced) { file ->
                    duplicate=referenced(file.uri)
                    if(!ticket.beginCommit()) throw DocumentImportException(ImportIssue.CANCELLED)
                    store.importDocument(file.uri.toString(),file.displayName,file.metadataTitle,
                        file.durationMs,file.sizeBytes)
                }
            } catch(_:Exception) { DocumentImportResult.Failed(ImportIssue.IO) }
            when(result) {
                is DocumentImportResult.Added -> {
                    try { importer.cacheThumbnail(result.value.id,result.thumbnailJpeg) } catch(_:Exception) { }
                    val entry=row(result.value,LibraryAvailability.AVAILABLE)
                    publish {
                        if(importing!==ticket) return@publish
                        importing=null
                        failedAccess.remove(entry.id)
                        updates.value=current.copy(rows=listOf(entry)+current.rows.filterNot { it.id==entry.id },
                            importing=false,duplicate=duplicate,issue=null)
                    }
                }
                is DocumentImportResult.Failed -> finishImportFailure(ticket,result.reason)
            }
        }
    }

    private fun finishImportFailure(ticket:LibraryOperation,issue:ImportIssue)=publish {
        if(importing!==ticket) return@publish
        ticket.cancel()
        importing=null
        updates.value=current.copy(importing=false,issue=issue.takeUnless { it==ImportIssue.CANCELLED })
        refresh()
    }

    fun cancelImport() {
        if(importing?.cancel()!=true) return
        importing=null
        updates.value=current.copy(importing=false,issue=null)
    }

    // The ID reserves local ownership while lookup and the provider probe are
    // pending. No Activity callback is captured in either job.
    fun resolve(id:String,restore:Long?,state:PlaybackState,validation:DocumentValidation<Uri>) {
        if(closed || opening!=null || state.active || state.restoring || validation.pending!=null) return
        val ticket=LibraryOperation()
        opening=ticket
        val cached=current.rows.find { it.id==id }
        state.requestLibrary(id,restore ?: cached?.takeIf { it.canResume }?.positionMs ?: 0L)
        clearNotice()
        io.execute {
            if(!ticket.waiting) return@execute
            try {
                val entry=store.nativeSnapshot().find { it.item.id==id }
                val item=entry?.item
                val uri=entry?.documentUri?.let(Uri::parse)
                val position=restore ?: item?.positionMs?.takeIf { item.durationMs<=0 || it<item.durationMs } ?: 0L
                publish {
                    if(opening!==ticket) return@publish
                    if(state.snapshot.libraryId!=id) return@publish
                    if(item==null || uri==null) {
                        opening=null
                        state.clear()
                        failure(ImportIssue.MISSING)
                        refresh()
                        return@publish
                    }
                    state.select(uri.toString(),position)
                    if(!validation.start(uri,position) { candidate ->
                        val issue=importer.checkForPlayback(candidate)
                        if(issue!=null) publish { if(opening===ticket) probeIssue=issue }
                        issue==null
                    }) {
                        opening=null
                        state.clear()
                        failure(ImportIssue.IO)
                    }
                }
            } catch(_:Exception) {
                publish {
                    if(opening!==ticket) return@publish
                    opening=null
                    state.clear()
                    failure(ImportIssue.IO)
                    refresh()
                }
            }
        }
    }

    // The provider can finish after removal and even a new grant for the same
    // URI. Re-read the index and persisted grant on the commit lane, never
    // promote a transient picker permission or a replacement row.
    fun confirm(state:PlaybackState,accepted:Boolean,reply:(Boolean)->Unit) {
        val ticket=opening
        val id=state.snapshot.libraryId
        val uri=state.snapshot.document
        if(ticket==null || id==null || uri==null) {
            reply(false)
            return
        }
        val problem=probeIssue
        io.execute {
            val generation=removals.get()
            val reason=try {
                when {
                    !accepted -> problem ?: ImportIssue.ACCESS
                    store.documentUri(id)!=uri -> ImportIssue.MISSING
                    Uri.parse(uri) !in readGrants() -> ImportIssue.ACCESS
                    else -> null
                }
            } catch(_:Exception) { ImportIssue.IO }
            publish {
                if(opening!==ticket || state.snapshot.libraryId!=id || state.snapshot.document!=uri)
                    return@publish
                cancelOpen()
                val issue=if(generation==removals.get()) reason else ImportIssue.MISSING
                if(issue!=null) {
                    val access=if(issue==ImportIssue.MISSING) LibraryAvailability.MISSING
                        else LibraryAvailability.UNREADABLE
                    failedAccess[id]=access
                    updates.value=current.copy(issue=issue,rows=current.rows.map {
                        if(it.id==id) it.copy(availability=access) else it
                    })
                }
                reply(issue==null)
            }
        }
    }

    fun decoderFailed(id:String) {
        failedAccess[id]=LibraryAvailability.UNREADABLE
        updates.value=current.copy(rows=current.rows.map {
            if(it.id==id) it.copy(availability=LibraryAvailability.UNREADABLE) else it
        })
    }

    fun cancelOpen() {
        probeIssue=null
        opening?.cancel()
        opening=null
    }

    fun favorite(id:String,value:Boolean)=edit(id) { store.setFavorite(id,value) }
    fun rename(id:String,title:String)=edit(id) { store.rename(id,title) }
    fun remove(id:String)=edit(id) {
        val uri=store.documentUri(id)?.let(Uri::parse) ?: return@edit
        if(store.remove(id)) {
            removals.incrementAndGet()
            try { importer.deleteThumbnail(id) } catch(_:Exception) { }
            if(!importer.releaseIfUnreferenced(uri,::referenced)) publish { failure(ImportIssue.IO) }
        }
    }

    private fun edit(id:String,action:()->Unit) {
        if(closed || current.damaged || current.loading || current.rows.none { it.id==id }) return
        clearNotice()
        io.execute {
            try {
                action()
                replaceRow(id,store.get(id))
            } catch(_:Exception) {
                publish { failure(ImportIssue.IO); refresh() }
            }
        }
    }

    private fun replaceRow(id:String,item:LibraryItem?) {
        publish {
            if(item==null) failedAccess.remove(id)
            val rows=current.rows.mapNotNull {
                if(it.id!=id) it else item?.let { saved ->
                    it.copy(title=saved.title,favorite=saved.favorite,positionMs=saved.positionMs,
                        durationMs=saved.durationMs,lastPlayedMs=saved.lastPlayedMs)
                }
            }
            updates.value=current.copy(rows=rows)
        }
    }

    fun checkpoint(id:String,uri:String,position:Long,duration:Long,force:Boolean) {
        if(closed || current.damaged) return
        val timestamp=System.currentTimeMillis()
        io.execute {
            try {
                if(store.documentUri(id)!=uri) return@execute
                if(store.checkpoint(id,position,duration,timestamp,force)) replaceRow(id,store.get(id))
            } catch(_:Exception) { publish { failure(ImportIssue.IO) } }
        }
    }

    fun close() {
        closed=true
        cancelOpen()
        importing?.cancel()
    }
}
