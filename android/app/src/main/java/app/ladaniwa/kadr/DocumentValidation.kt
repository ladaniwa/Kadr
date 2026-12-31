package app.ladaniwa.kadr

import java.lang.ref.WeakReference
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.Executor
import java.util.concurrent.Semaphore
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/** start/cancel/complete and pending are confined to the owner's main thread. */
internal class DocumentValidation<T>(
    private val main: Executor,
    private val onResult: (T, Long?, Boolean) -> Unit
) {
    class Selection<T>(val document: T, val position: Long?)
    var pending: Selection<T>? = null
        private set

    fun cancel() { pending = null }

    // probe may block in a provider and must not capture the Activity. Both
    // the worker budget and executor span Activity recreation. No provider
    // interruption is assumed: Leave one spare lane for a retry after Cancel.
    fun start(document: T, position: Long?, probe: (T) -> Boolean): Boolean {
        if (pending != null || !slots.tryAcquire()) return false
        val selection = Selection(document, position)
        pending = selection
        val owner = WeakReference(this)
        val dispatch = main
        workers.execute {
            val accepted = try { probe(document) } catch (_: RuntimeException) { false }
                finally { slots.release() }
            dispatch.execute { owner.get()?.complete(selection, accepted) }
        }
        return true
    }

    private fun complete(selection: Selection<T>, accepted: Boolean) {
        if (pending !== selection) return
        pending = null
        onResult(selection.document, selection.position, accepted)
    }

    private companion object {
        const val LIMIT = 2
        // Acquire before submitting; a permit includes time spent in the
        // queue. If both calls are stuck, reject rather than queue/wait.
        val slots = Semaphore(LIMIT)
        val workers = ThreadPoolExecutor(LIMIT, LIMIT, 30L, TimeUnit.SECONDS,
            ArrayBlockingQueue<Runnable>(LIMIT), { job ->
                Thread(job, "Kadr document check").apply { isDaemon = true }
            }).apply { allowCoreThreadTimeOut(true) }
    }
}
