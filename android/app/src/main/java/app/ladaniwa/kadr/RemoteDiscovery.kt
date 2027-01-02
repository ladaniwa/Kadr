package app.ladaniwa.kadr

import com.google.gson.JsonElement

/** Untrusted JavaScript output, never a network grant. No page-supplied labels reach the UI. */
internal class RemoteDiscovery private constructor(val reason:String,val sources:List<Source> = emptyList()) {
    data class Source(val url:String,val mime:String?) {
        override fun toString()="Source(<private>)"
    }
    val protectedMedia get()=reason=="protected_media"
    fun accepts(source:Source)=reason=="ready" && source in sources
    override fun toString()="RemoteDiscovery($reason)"

    companion object {
        private val invalid=RemoteDiscovery("unsupported_source")
        private val protectedResult=RemoteDiscovery("protected_media")
        private fun JsonElement?.stringValue():String? =
            if(this!=null && isJsonPrimitive && asJsonPrimitive.isString) asString else null

        fun decode(result:String?,page:String):RemoteDiscovery {
            if(result==null || result.length>65536) return invalid
            return try {
                val reply=parse(result).asJsonObject
                if(reply.get("page").stringValue()!=page) return invalid
                val flag=reply.get("protected")
                if(flag!=null && (!flag.isJsonPrimitive || !flag.asJsonPrimitive.isBoolean || flag.asBoolean))
                    return protectedResult
                when(val reason=reply.get("reason").stringValue()) {
                    "protected_media" -> return protectedResult
                    "no_video","waiting_source","embedded_unavailable","ad_or_preview","ambiguous_media" -> return RemoteDiscovery(reason)
                    "ready" -> Unit
                    else -> return invalid
                }
                val urls=reply.getAsJsonArray("urls")
                val types=reply.getAsJsonArray("types")
                if(urls.size() !in 1..8 || types.size()!=urls.size()) return invalid
                val found=mutableListOf<Source>()
                for(i in 0 until urls.size()) {
                    val raw=urls[i].stringValue() ?: return invalid
                    val mime=when(types[i].stringValue()?.lowercase()) {
                        "video/mp4" -> "video/mp4"
                        "application/x-mpegurl","application/vnd.apple.mpegurl" -> "application/vnd.apple.mpegurl"
                        else -> return invalid
                    }
                    val uri=KadrRemoteUrls.mediaCandidate(raw,mime) ?: continue
                    val source=Source(uri.toASCIIString(),mime)
                    if(found.any { it.url==source.url && it.mime!=mime }) return invalid
                    if(source !in found) found+=source
                }
                if(found.isEmpty()) invalid else RemoteDiscovery("ready",found)
            } catch(_:Exception) { invalid }
        }
    }
}
