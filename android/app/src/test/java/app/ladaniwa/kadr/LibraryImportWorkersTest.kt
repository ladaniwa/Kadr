package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class LibraryImportWorkersTest {
    @Test fun hungProviderLeavesOneRetryLaneAndRejectsANewQueuedRequest() {
        val workers = newImportProbeExecutor()
        val first = LibraryOperation()
        val second = LibraryOperation()
        val started1 = CountDownLatch(1)
        val started2 = CountDownLatch(1)
        val release1 = CountDownLatch(1)
        val release2 = CountDownLatch(1)
        val stale = AtomicBoolean(false)
        val completed2 = CountDownLatch(1)
        val queued = AtomicBoolean(false)
        try {
            assertTrue(workers.executeImport(first, {
                started1.countDown(); release1.await(); "first"
            }) { stale.set(true) })
            assertTrue(started1.await(3, TimeUnit.SECONDS))
            assertTrue(first.cancel())
            assertTrue(workers.executeImport(second, {
                started2.countDown(); release2.await(); "second"
            }) { completed2.countDown() })
            assertTrue(started2.await(3, TimeUnit.SECONDS))
            assertFalse(workers.executeImport(LibraryOperation(), { queued.set(true) }) {})
            release2.countDown()
            assertTrue(completed2.await(3, TimeUnit.SECONDS))
            release1.countDown()
            // Both provider jobs must return before asserting no stale callback or hidden queue.
            workers.shutdown()
            assertTrue(workers.awaitTermination(3,TimeUnit.SECONDS))
            assertFalse(stale.get())
            assertFalse(queued.get())
        } finally {
            release1.countDown()
            release2.countDown()
            workers.shutdown()
        }
    }

    @Test fun cancellationBeforeInspectionDoesNotReadTheProvider() {
        val workers = newImportProbeExecutor()
        val ticket = LibraryOperation()
        val read = AtomicBoolean(false)
        val completed = AtomicBoolean(false)
        ticket.cancel()
        try {
            // Already canceled work may be rejected before submission, or be accepted and skipped.
            workers.executeImport(ticket, { read.set(true) }) { completed.set(true) }
            workers.shutdown()
            assertTrue(workers.awaitTermination(3,TimeUnit.SECONDS))
            assertFalse(read.get())
            assertFalse(completed.get())
        } finally { workers.shutdown() }
    }

    @Test fun cancelAfterSuccessfulProbeLosesNoCommitOwnership() {
        val ticket = LibraryOperation()
        assertTrue(ticket.cancel())
        assertFalse(ticket.beginCommit())
        val committed = LibraryOperation()
        assertTrue(committed.beginCommit())
        assertFalse(committed.cancel())
    }
}
