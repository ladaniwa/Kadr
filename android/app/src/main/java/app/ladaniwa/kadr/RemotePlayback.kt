package app.ladaniwa.kadr

// A retry carries only an in-memory source and position. It grants no network access.
internal class RemoteTarget(val page:String,val media:String) {
    var position=0L
    override fun toString()="RemoteTarget(<private>)"
}

// A lease is never reactivated. The browser and decoder get distinct instances.
internal class RemoteLease(private val metered:Boolean) {
    @Volatile private var open=true
    fun allows(connected:Boolean,costly:Boolean)=open && connected && (!costly || metered)
    fun meteredAllowed()=open && metered
    fun close() { open=false }
}

internal enum class RemoteEnd { CLOSED, FAILED, NETWORK, BACKGROUND }
