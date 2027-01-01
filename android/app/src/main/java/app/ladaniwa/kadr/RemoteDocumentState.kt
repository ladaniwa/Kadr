package app.ladaniwa.kadr

/** A script completion or open confirmation must still belong to the same committed document,
 * including when another navigation or reload happened to reuse its URL. UI-thread confined. */
internal class RemoteDocumentState {
    data class Ticket(val generation: Long, val page: String)
    var generation: Long = 0
        private set
    private var resumable = false
    private var loading: String? = null
    private var ready: String? = null

    fun clear() = start(null)
    fun start(url: String?) {
        generation++
        resumable = url != null
        loading = url
        ready = null
    }
    fun fail(reported: String): Boolean {
        if (reported != loading && reported != ready) return false
        clear()
        return true
    }
    fun finish(reported: String, visible: String?) {
        if (reported == loading && reported == visible) {
            ready = reported
            loading = null
        }
    }
    fun blockResume() { resumable=false }
    fun forResume(visible: String?) = if (resumable) ticket(visible)?.page else null
    fun ticket(visible: String?): Ticket? = ready?.takeIf { it == visible }?.let { Ticket(generation, it) }
    fun owns(ticket: Ticket, visible: String?) = generation == ticket.generation && ticket.page == visible && ready == visible
}
