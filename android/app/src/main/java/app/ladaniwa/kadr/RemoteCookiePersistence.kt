package app.ladaniwa.kadr

import android.webkit.CookieManager
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/** Flush the platform's first-party cookie store without blocking a UI close or an actual grant
 * revocation on disk I/O. There is at most one queued flush irrespective of page navigation.
 * This service never receives URLs, reads cookie values, or changes a server's expiry policy. */
internal object RemoteCookiePersistence {
    private val generation=AtomicLong()
    private val queued=AtomicBoolean()
    private val worker=Executors.newSingleThreadExecutor { task ->
        Thread(task,"Kadr cookie persistence").apply { isDaemon=true }
    }

    fun schedule() {
        generation.incrementAndGet()
        submit()
    }

    private fun submit() {
        if(!queued.compareAndSet(false,true)) return
        worker.execute {
            val revision=generation.get()
            try { CookieManager.getInstance().flush() }
            catch (_:RuntimeException) { /* WebView still owns the ordinary cookie store. */ }
            finally {
                queued.set(false)
                // A committed login may have happened while the blocking flush was running.
                if(generation.get()!=revision) submit()
            }
        }
    }
}
