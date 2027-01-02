package app.ladaniwa.kadr

// A retry carries only an in-memory source and position. It grants no network access.
internal class RemoteTarget(val page:String,val media:String,val mimeHint:String?=null) {
    val isHls=KadrRemoteUrls.source(media,mimeHint)?.mime==KadrRemoteUrls.HLS
    var position=0L
    override fun toString()="RemoteTarget(<private>)"
}

// A lease is never reactivated. The browser and decoder get distinct instances.
internal class RemoteLease private constructor(
    private val metered:Boolean,
    private val source:RemoteTarget?,
    private val origins:Set<String>
) {
    constructor(metered:Boolean):this(metered,null,emptySet())
    // Bound to one browser selection, never stored in the ViewModel or a saved snapshot.
    // Reopening the same address creates a new offer; a cached position grants nothing.
    class Offer private constructor(
        val target:RemoteTarget,
        val pageOrigin:String,
        val mediaOrigin:String
    ) {
        companion object {
            fun create(target:RemoteTarget):Offer? {
                val page=KadrRemoteUrls.origin(target.page) ?: return null
                KadrRemoteUrls.mediaCandidate(target.media,target.mimeHint) ?: return null
                val media=KadrRemoteUrls.origin(target.media) ?: return null
                return Offer(target,page,media)
            }
        }
        val crossOrigin get()=pageOrigin!=mediaOrigin
        private var pending=true
        fun cancel() { pending=false }
        fun grant(metered:Boolean,confirmedOrigin:String?):RemoteLease? {
            if(!pending || confirmedOrigin!=mediaOrigin) return null
            pending=false
            return RemoteLease(metered,target,java.util.Collections.unmodifiableSet(setOf(pageOrigin,mediaOrigin)))
        }
        override fun toString()="RemoteOffer(<private>)"
    }

    private var claimed=false
    // Claim and attach run on the main thread. The transport only reads the volatile permit.
    fun claim(target:RemoteTarget):Boolean {
        if(!open || claimed || target!==source) return false
        claimed=true
        return true
    }
    fun approvedOrigins(target:RemoteTarget):Set<String>? =
        if(open && claimed && source===target) origins else null
    @Volatile private var open=true
    fun allows(connected:Boolean,costly:Boolean)=open && connected && (!costly || metered)
    fun meteredAllowed()=open && metered
    fun close() { open=false }
}

internal enum class RemoteEnd {
    CLOSED, FAILED, UNSUPPORTED, ORIGIN_REQUIRED, NETWORK, BACKGROUND;

    val retry get()=this==NETWORK || this==BACKGROUND

    // Policy and decoder errors stop native requests but do not destroy the user's
    // return page. A network loss or an unapproved costly route still revokes it.
    fun keepPage(costly:Boolean?,meteredApproved:Boolean)=
        this!=NETWORK && costly!=null && (!costly || meteredApproved)
}

/** Only connectivity failures offer an explicit retry; never retry denied/protected source policy. */
internal fun remoteFailureReason(terminal:String?,connectionFailure:Boolean):RemoteEnd =
    when {
        terminal=="unsupported_type" || terminal=="protected_media" -> RemoteEnd.UNSUPPORTED
        terminal=="origin_consent_required" -> RemoteEnd.ORIGIN_REQUIRED
        terminal=="offline" || terminal=="metered" || terminal==null && connectionFailure -> RemoteEnd.NETWORK
        else -> RemoteEnd.FAILED
    }
