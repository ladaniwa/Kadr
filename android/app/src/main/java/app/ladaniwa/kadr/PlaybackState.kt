package app.ladaniwa.kadr

// Only this value may cross process death. A document is a candidate, never a
// grant. No panel id, ownership token, validation result or play intent survives.
internal data class PlaybackSnapshot(
    val document:String?=null,
    val localTime:Long=0,
    val demoTime:Long?=null,
    val pickerOpen:Boolean=false,
    val libraryId:String?=null
) {
    override fun toString()="PlaybackSnapshot(<private>)"
}

internal class PlaybackState(saved:PlaybackSnapshot=PlaybackSnapshot()) {
    // Opaque identity only. No Activity, View or callback is retained.
    class Screen
    private var screen:Screen?=null
    fun bindScreen()=Screen().also { screen=it }
    fun ownsScreen(token:Screen)=screen===token
    fun retireScreen(token:Screen):Boolean {
        if(!ownsScreen(token)) return false
        screen=null
        return true
    }
    fun cancelSelection(token:Screen):Boolean {
        if(!ownsScreen(token) || active || snapshot.document==null) return false
        clear()
        return true
    }

    var snapshot=if(listOf(saved.document!=null || saved.libraryId!=null,saved.demoTime!=null,saved.pickerOpen).count { it }>1 ||
        saved.localTime<0 || (saved.demoTime ?: 0)<0) PlaybackSnapshot() else saved
        private set
    var owner=0L
        private set
    var validated=false
        private set
    var remote:RemoteTarget?=null
        private set
    private var browsing=false
    val browserReserved get()=browsing && !active
    fun reserveBrowser() {
        check(!exclusive && !active && !restoring)
        browsing=true
    }
    fun beginRemote(target:RemoteTarget) {
        check(!active && !restoring && (!exclusive || browsing))
        browsing=false
        remote=target
    }
    val position get()=remote?.position ?: snapshot.demoTime ?: snapshot.localTime
    val restoring get()=owner==0L && snapshot.demoTime!=null
    val active get()=owner!=0L || validated || remote!=null
    val exclusive get()=browsing || remote!=null || snapshot.pickerOpen || snapshot.document!=null || snapshot.libraryId!=null

    // Only a pause requested by this viewing can be undone by the panel.
    // A focus interruption, user action or lifecycle pause revokes that right.
    private var usagePaused=false
    fun pauseUsage(id:Long,playing:Boolean) {
        if(id==owner && owner!=0L && playing) usagePaused=true
    }
    fun resumeUsage(id:Long):Boolean {
        if(id!=owner || !usagePaused) return false
        interrupt()
        return true
    }
    fun interrupt() { usagePaused=false }

    fun picker(open:Boolean) {
        check(!browsing && !active && !restoring && snapshot.document==null && snapshot.libraryId==null)
        snapshot=PlaybackSnapshot(pickerOpen=open)
    }
    fun requestLibrary(id:String,time:Long) {
        check(!browsing && !active && !restoring && !snapshot.pickerOpen)
        snapshot=PlaybackSnapshot(localTime=time.coerceAtLeast(0),libraryId=id)
    }
    fun select(document:String,time:Long) {
        check(!browsing && !active && !restoring)
        snapshot=snapshot.copy(document=document,localTime=time.coerceAtLeast(0))
    }
    fun acceptDocument() {
        check(snapshot.document!=null && owner==0L)
        validated=true
    }
    // Called only by an accepted Session effect. A restored demo must first
    // negotiate a new stream with this panel, even if ids happen to match.
    fun stream(id:Long):Boolean {
        check(!exclusive && id>0)
        val resume=restoring
        snapshot=PlaybackSnapshot(demoTime=if(resume) position else 0L)
        interrupt()
        owner=id
        return !resume
    }
    fun canAttach(panelOwner:Long)=active && panelOwner==owner
    fun checkpoint(time:Long) {
        val at=time.coerceAtLeast(0)
        remote?.let { it.position=at; return }
        if(validated) snapshot=snapshot.copy(localTime=at)
        else if(owner!=0L) snapshot=snapshot.copy(demoTime=at)
    }
    fun detach() {
        interrupt()
        owner=0
        validated=false
        remote=null
        browsing=false
        if(snapshot.libraryId!=null) snapshot=snapshot.copy(document=null)
    }
    fun clear() {
        detach()
        snapshot=PlaybackSnapshot()
    }
}

// Cancellation and the first durable write are mutually exclusive. Once the
// commit owns this request a late Cancel must not pretend the write was undone.
internal class LibraryOperation {
    private val pending=java.util.concurrent.atomic.AtomicBoolean(true)
    fun cancel()=pending.compareAndSet(true,false)
    fun beginCommit()=pending.compareAndSet(true,false)
    val waiting get()=pending.get()
}

// One decoder lifetime. Never report a startup placeholder, a failed open, or
// a merely displayed paused poster as viewing history.
internal class LibraryProgress(private val initial:Long) {
    private var lastPosition=-1L
    private var lastWrite=0L
    private var forced=false
    private var explicitSeek=false
    private var played=false

    fun seek() { explicitSeek=true }
    fun record(position:Long,duration:Long,rendered:Boolean,playing:Boolean,force:Boolean,now:Long):Boolean {
        if(!rendered || duration<=0 || position<0 || (position==0L && initial>0 && !explicitSeek)) return false
        if(playing) played=true
        if(!played && !explicitSeek) return false
        if((position==lastPosition && (forced || !force)) || (!force && (!playing || lastPosition>=0 && now-lastWrite<15_000))) return false
        forced=force
        lastPosition=position
        lastWrite=now
        return true
    }
}
