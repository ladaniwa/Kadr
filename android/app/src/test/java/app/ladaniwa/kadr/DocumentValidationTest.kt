package app.ladaniwa.kadr

import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executor
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.junit.Assert.*
import org.junit.Test

class DocumentValidationTest {
    private class MainQueue : Executor {
        private val callbacks = LinkedBlockingQueue<Runnable>()
        override fun execute(task: Runnable) { callbacks.add(task) }
        fun deliver() = checkNotNull(callbacks.poll(5, TimeUnit.SECONDS)) { "provider did not finish" }.run()
    }

    private fun readableVideo(mime: String?) = acceptsVideoDocument("content", "picker", true, mime, true)

    private class SlowProvider {
        val entered = CountDownLatch(1)
        val release = CountDownLatch(1)
        fun getType(): String {
            entered.countDown()
            check(release.await(10, TimeUnit.SECONDS))
            return "video/mp4"
        }
        fun awaitEntry() = assertTrue("provider not entered", entered.await(5, TimeUnit.SECONDS))
    }

    @Test fun cancelAllowsTheSameDocumentToBeSelectedAgainBeforeFirstProviderReturns() {
        val main = MainQueue()
        val accepted = mutableListOf<Long?>()
        val validation = DocumentValidation<String>(main) { _, position, valid ->
            assertTrue(valid); accepted.add(position)
        }
        val first = SlowProvider()
        try {
            assertTrue(validation.start("selected", 31L) { readableVideo(first.getType()) })
            first.awaitEntry()
            validation.cancel()
            assertNull(validation.pending)
            assertTrue(validation.start("selected", 0L) { true })
            main.deliver()
            assertEquals(listOf(0L), accepted)
            assertNull(validation.pending)
        } finally { first.release.countDown() }
        main.deliver()
        assertEquals("late success must not reopen the cancelled selection", listOf(0L), accepted)
    }

    @Test fun alreadyPostedResultCannotClearNewPendingOrOverrideDeniedDocument() {
        val main = MainQueue()
        val results = mutableListOf<Boolean>()
        val validation = DocumentValidation<String>(main) { _, _, valid -> results.add(valid) }
        val second = SlowProvider()
        assertTrue(validation.start("first", null) { true })
        validation.cancel()
        try {
            assertTrue(validation.start("unreadable", null) {
                second.getType()
                throw SecurityException("access revoked")
            })
            second.awaitEntry()
            main.deliver()
            assertTrue(results.isEmpty())
            assertEquals("unreadable", validation.pending?.document)
        } finally { second.release.countDown() }
        main.deliver()
        assertEquals(listOf(false), results)
        assertNull(validation.pending)
        assertTrue(validation.start("malformed MIME", null) { readableVideo("video/*") })
        main.deliver()
        assertEquals(listOf(false, false), results)
        assertNull(validation.pending)
    }

    @Test fun blockedProvidersAcrossActivityLifetimesAreBoundedAndSaturationIsRetryable() {
        val main = MainQueue()
        val seen = mutableListOf<String>()
        fun owner() = DocumentValidation<String>(main) { doc, _, _ -> seen.add(doc) }
        val first = owner()
        val second = owner()
        val replacement = owner()
        val providers = List(2) { SlowProvider() }
        val extraChecks = AtomicInteger()
        try {
            assertTrue(first.start("old activity", null) { readableVideo(providers[0].getType()) })
            providers[0].awaitEntry()
            first.cancel() // Activity teardown
            assertTrue(second.start("another provider", null) { readableVideo(providers[1].getType()) })
            providers[1].awaitEntry()
            second.cancel()
            repeat(25) {
                assertFalse(replacement.start("surplus", null) { extraChecks.incrementAndGet(); true })
                assertNull(replacement.pending)
            }
        } finally { providers.forEach { it.release.countDown() } }
        repeat(2) { main.deliver() }
        assertEquals(0, extraChecks.get())
        assertTrue(seen.isEmpty())
        assertTrue(replacement.start("new activity", null) { true })
        main.deliver()
        assertEquals(listOf("new activity"), seen)
    }
}
