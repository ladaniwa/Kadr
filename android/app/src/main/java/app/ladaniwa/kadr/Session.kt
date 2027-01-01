package app.ladaniwa.kadr

import com.google.gson.*
import java.util.UUID

internal const val ORIGIN = "https://appassets.androidplatform.net"
internal const val CLIP = "$ORIGIN/demo.mp4"

// All transitions run on the Activity main thread. A callback cannot reenter a
// half-applied transition. Host events never enter via the WebView listener.
internal class Session(private val codec:Codec, private val clip:String,
                       private val effect:(String,Long)->Unit) {
    private var panel=""
    private var caps=emptySet<String>()
    var inSeq=0L
        private set
    private var outSeq=0L
    private var fence=0L
    private var path=-1L
    private var revision=-1L
    private var pendingTransition=0L
    private var high=0L
    private var stage="hello"
    private var busy=false
    var owner=0L
        private set
    // A native-only document viewer never borrows or exposes a bridge owner.
    val idleForLocal get()=stage=="active" && owner==0L && pendingTransition==0L
    var localExclusive=false

    fun revoke() {
        owner=0L
        pendingTransition=0L
        localExclusive=false
        stage="closed"
    }

    fun intent(op:String,v:JsonObject):String {
        if(stage!="active") return "state"
        if(op in listOf("stop","pauseUsage","resumeUsage") &&
            (owner==0L || v["id"]?.asLong!=owner || v.size()!=1)) return "stale"
        if(op=="stream" && (v.num("id")<=high || v.num("pathEpoch")!=path)) return "stale"
        return ""
    }

    fun apply(m:JsonObject):String {
        if(busy) return "state"
        busy=true
        try { return process(m) } finally { busy=false }
    }

    private fun process(m:JsonObject):String {
        val event=m.has("type")
        val hello=stage=="hello"
        val err=codec.inspect(m,if(hello) setOf("core") else caps)
        if(err!="") return err
        val name=m.str(if(event) "type" else "op")
        val seq=m.num("seq")
        if(!hello && panel!=m.str("panel")) return "session"
        if(seq <= (if(event) outSeq else inSeq)) return "sequence"
        if(m.num("fence")!=fence+(if(name=="cleared") 1 else 0)) return "stale"
        val value=m["value"]
        if(event) {
            when(name) {
                "hello" -> {
                    if(!hello || seq!=1L) return "state"
                    panel=m.str("panel")
                    caps=value.asJsonObject.getAsJsonArray("capabilities").map { it.asString }.toSet()
                    stage="ready"
                }
                "stores" -> if(stage=="stores") stage="init" else return "state"
                "init" -> if(stage=="init") stage="active" else return "state"
                "path" -> {
                    val epoch=value.asJsonObject.num("pathEpoch")
                    val next=value.asJsonObject.obj("meter").num("revision")
                    if(stage!="active" || epoch<path || (epoch==path && next<revision)) return "stale"
                    revision=next
                    path=epoch
                }
                "cleared" -> if(stage=="clearing") { fence++; stage="active" } else return "state"
                "controlsExit","streamError" -> if(value.asLong!=owner) return "stale"
                "ownership" -> {
                    val v=value.asJsonObject
                    val expected=if(owner==0L) json() else json("id" to owner)
                    if(v.num("requestSeq")!=pendingTransition || v.obj("owner")!=expected) return "stale"
                    pendingTransition=0
                }
                else -> return "unsupported"
            }
            outSeq=seq
            return ""
        }
        val v=value.asJsonObject
        if(name=="ready") {
            if(stage!="ready" || seq!=1L || v.getAsJsonArray("capabilities").map { it.asString }!=caps.toList()) return "state"
            stage="stores"
            inSeq=seq
            return ""
        }
        if(stage!="active") return "state"
        inSeq=seq // stale wire commands still consume their sequence number
        // An accepted wire request can still fail policy and ACK its retained owner.
        if(name=="stream" || name=="stop") pendingTransition=seq
        val error=intent(name,v)
        if(error!="") return error
        val old=owner
        when(name) {
            "stream" -> {
                if(localExclusive || v.str("url")!=clip || v.size()!=7 || v.num("limit")!=0L || v["time"].asDouble!=0.0) return "unsupported"
                high=v.num("id")
                owner=high
            }
            "clear" -> { pendingTransition=0; owner=0; stage="clearing" }
            "stop" -> owner=0
            "pauseUsage","resumeUsage","save" -> Unit
            else -> return "unsupported"
        }
        effect(name,if(name=="stream") owner else old)
        return ""
    }
}

internal class Host(codec:Codec, private val write:(String)->Unit, effect:(String,Long)->Unit) {
    private val panel=UUID.randomUUID().toString().uppercase()
    private val session=Session(codec,CLIP,effect)
    private var seq=0L
    private var fence=0L
    private var busy=false
    private var closed=false
    private var settings=""
    val owner get()=session.owner
    val idleForLocal get()=!closed && session.idleForLocal
    // Reject a panel stream with the normal ownership ACK while native
    // playback is reserved. No URI or document metadata enters this host.
    var localExclusive:Boolean
        get()=session.localExclusive
        set(value) { session.localExclusive=value }
    fun close() { closed=true; session.revoke() }

    private fun emit(name:String,value:JsonElement):Boolean {
        if(closed) return false
        val m=json("v" to 2,"type" to name,"panel" to panel,"seq" to seq+1,"fence" to fence,"value" to value)
        if(session.apply(m)!="") return false
        seq++
        write(m.toString())
        return true
    }
    fun start() = emit("hello",json("capabilities" to JsonArray().apply { add("core"); add("playback") }))
    fun exit(id:Long,failed:Boolean=false) = emit(if(failed) "streamError" else "controlsExit",JsonPrimitive(id))

    fun receive(raw:String):String {
        if(closed || busy) return "state"
        if(raw.length>131072) return "schema"
        val m=runCatching { parse(raw).asJsonObject }.getOrNull() ?: return "schema"
        if(m.has("type")) return "schema"
        busy=true
        try {
            val before=session.inSeq
            val result=session.apply(m)
            if(result!="" && result!="stale" && result!="unsupported") return result
            val op=m.str("op")
            if(session.inSeq>before && (op=="stream" || op=="stop")) {
                val target=if(owner==0L) json() else json("id" to owner)
                emit("ownership",json("requestSeq" to m.num("seq"),"owner" to target))
            }
            if(result!="") return result
            when(op) {
                "ready" -> {
                    emit("stores",json("library" to "","libraryCopy" to "","traffic" to "","updates" to "",
                        "playbackPosition" to "","mirrored" to false,"libraryUnavailable" to true,
                        "learningUnavailable" to true,"learning" to ""))
                    emit("init",JsonPrimitive(settings))
                    emit("path",json("kind" to "off","limited" to false,"allowed" to false,"costly" to false,
                        "loaded" to false,"networkSession" to false,"pathEpoch" to 1,
                        "meter" to json("mode" to 0,"revision" to 0,"remaining" to 0,"viewing" to false,
                            "revokePending" to false,"canRequest" to false)))
                }
                "save" -> settings=m.obj("value").str("data")
                "clear" -> { settings=""; fence++; emit("cleared",JsonPrimitive(true)) }
            }
            return ""
        } finally { busy=false }
    }
}
