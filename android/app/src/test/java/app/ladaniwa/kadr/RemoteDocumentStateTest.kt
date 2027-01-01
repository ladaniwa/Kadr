package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test

class RemoteDocumentStateTest {
    private val page = "https://video.example.org/watch"
    @Test fun pendingFailureAndReloadDoNotHandoffAnOldSelection() {
        val state = RemoteDocumentState()
        state.start(page)
        assertNull(state.ticket(page))
        state.finish(page, page)
        val old = requireNotNull(state.ticket(page))
        state.start(page)
        assertFalse(state.owns(old, page))
        state.finish(page, page)
        assertFalse(state.owns(old, page))
        assertNotNull(state.ticket(page))
        state.clear()
        state.finish(page, page)
        assertNull(state.ticket(page))
    }
    @Test fun resumeKeepsTheExactPageOnlyForTheCurrentDocument() {
        val state=RemoteDocumentState()
        val value=page+"?edition=wide"
        state.start(value)
        assertNull(state.forResume(value))
        state.finish(value,value)
        assertEquals(value,state.forResume(value))
        assertNull(state.forResume(value+"2"))
        state.blockResume()
        assertNull(state.forResume(value))
        state.start(page); state.finish(page,page)
        assertEquals(page,state.forResume(page))
    }
    @Test fun sameDocumentHistoryMovesTicketWithoutMakingPendingDocumentReady() {
        val state=RemoteDocumentState()
        val next=page+"/episode-2"
        state.start(page)
        assertFalse(state.moveWithinDocument(next,next))
        state.finish(page,page)
        val old=requireNotNull(state.ticket(page))
        assertFalse(state.moveWithinDocument(next,page))
        state.blockResume()
        assertTrue(state.moveWithinDocument(next,next))
        assertFalse(state.owns(old,next))
        assertNotNull(state.ticket(next))
        assertNull(state.forResume(next))
    }
    @Test fun oldFailureCannotDisableTheSelectedDocument() {
        val state=RemoteDocumentState()
        val next=page+"2"
        state.start(page)
        state.start(next)
        assertFalse(state.fail(page))
        state.finish(next,next)
        assertNotNull(state.ticket(next))
        assertTrue(state.fail(next))
        state.finish(next,next)
        assertNull(state.ticket(next))
    }
    @Test fun stalePageFinishedAndUrlChangeAreNotReady() {
        val state = RemoteDocumentState()
        val next = page + "2"
        state.start(page)
        state.start(next)
        state.finish(page, page)
        state.finish(next, page)
        assertNull(state.ticket(page))
        assertNull(state.ticket(next))
        state.finish(next, next)
        val current = requireNotNull(state.ticket(next))
        assertTrue(state.owns(current, next))
        assertFalse(state.owns(current, page))
    }
}
