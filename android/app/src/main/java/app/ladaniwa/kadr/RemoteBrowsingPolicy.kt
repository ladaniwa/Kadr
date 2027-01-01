package app.ladaniwa.kadr

/** Web navigation authorizations are separate from native transport authorizations. Ordinary
 * web resources may use public HTTPS on other origins (JS/CSS/CDN) without granting either a
 * top-level navigation or native playback. Platform WebView enforces its own web security.
 */
internal class RemoteBrowsingPolicy {
    @Volatile private var approved=emptySet<String>()

    fun approve(raw:String):Boolean {
        val value=origin(raw) ?: return false
        approved=approved+value
        return true
    }

    fun clear() { approved=emptySet() }
    fun isApproved(raw:String)=origin(raw)?.let { approved.contains(it) }==true
    fun allows(raw:String,method:String,main:Boolean):Boolean {
        val host=origin(raw) ?: return false
        val snapshot=approved
        return snapshot.isNotEmpty() && method in setOf("GET","HEAD","POST","OPTIONS") &&
            (!main || snapshot.contains(host))
    }

    companion object {
        /** A fragment belongs only to the browser, never to native transport. */
        fun page(raw:String):String? {
            if(raw.length>4096 || raw.any { it<=' ' || it=='\\' || it>='\u007f' }) return null
            if(runCatching { java.net.URI(raw) }.isFailure) return null
            val hash=raw.indexOf('#')
            if(hash>=0) {
                val fragment=raw.substring(hash+1)
                if(Regex("%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)",RegexOption.IGNORE_CASE).containsMatchIn(fragment)) return null
            }
            val address=raw.substringBefore('#')
            return if(KadrRemoteUrls.page(address)!=null) raw else null
        }
        fun origin(raw:String):String? = page(raw)?.substringBefore('#')?.let { KadrRemoteUrls.origin(it) }
        fun input(raw:String):String? {
            val clean=raw.trim()
            val url=if(clean.contains("://")) clean else if(clean.contains(':')) return null else "https://$clean"
            return page(url)
        }
    }
}
