package app.ladaniwa.kadr

// Only this value may cross process death. A document is a candidate, never a
// grant. No panel id, ownership token, validation result or play intent survives.
internal data class PlaybackSnapshot(
    val document:String?=null,
    val localTime:Long=0,
    val demoTime:Long?=null,
    val pickerOpen:Boolean=false
)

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

    var snapshot=if(listOf(saved.document!=null,saved.demoTime!=null,saved.pickerOpen).count { it }>1 ||
        saved.localTime<0 || (saved.demoTime ?: 0)<0) PlaybackSnapshot() else saved
        private set
    var owner=0L
        private set
    var validated=false
        private set
    val position get()=snapshot.demoTime ?: snapshot.localTime
    val restoring get()=owner==0L && snapshot.demoTime!=null
    val active get()=owner!=0L || validated
    val exclusive get()=snapshot.pickerOpen || snapshot.document!=null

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
        check(!active && !restoring && snapshot.document==null)
        snapshot=PlaybackSnapshot(pickerOpen=open)
    }
    fun select(document:String,time:Long) {
        check(!active && !restoring)
        snapshot=PlaybackSnapshot(document,time.coerceAtLeast(0))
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
        if(validated) snapshot=snapshot.copy(localTime=at)
        else if(owner!=0L) snapshot=snapshot.copy(demoTime=at)
    }
    fun detach() {
        interrupt()
        owner=0
        validated=false
    }
    fun clear() {
        detach()
        snapshot=PlaybackSnapshot()
    }
}
