package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test

class RemoteDiscoveryTest {
    private val page="https://site.example.org/watch#part"
    private val media="https://cdn.example.org/video"
    private fun scan(url:String=media,mime:String="video/mp4",reason:String="ready",extra:String="")=
        RemoteDiscovery.decode("""{"page":"$page","urls":["$url"],"types":["$mime"],"reason":"$reason"$extra}""",page)

    @Test fun typedCandidateCannotBorrowATypeFromADifferentElement() {
        val result=scan()
        assertEquals("video/mp4",result.sources.single().mime)
        assertEquals("application/vnd.apple.mpegurl",scan(mime="application/x-mpegURL").sources.single().mime)
        assertTrue(scan(mime="").sources.isEmpty())
        assertTrue(scan(mime="text/html").sources.isEmpty())
        assertTrue(scan(url="$media?token=private").sources.isEmpty())
        assertTrue(scan(url="https://127.0.0.1/video.mp4").sources.isEmpty())
        assertTrue(RemoteDiscovery.decode("""{"page":"$page","urls":["$media"],"types":[],"reason":"ready"}""",page).sources.isEmpty())
        assertFalse(result.toString().contains(media))
        assertFalse(result.sources.single().toString().contains(media))
    }

    @Test fun excludedOrAmbiguousVideoCannotKeepAnEarlierAction() {
        val earlier=scan().sources.single()
        for(reason in listOf("ad_or_preview","ambiguous_media")) {
            val result=scan(reason=reason)
            assertEquals(reason,result.reason)
            assertTrue(result.sources.isEmpty())
            assertFalse(result.accepts(earlier))
            assertTrue(scan(reason=reason,extra=""","protected":true""").protectedMedia)
        }
    }

    @Test fun revalidationComparesBothUrlAndType() {
        val selected=scan().sources.single()
        assertTrue(scan().accepts(selected))
        assertFalse(scan(url="$media-2").accepts(selected))
        assertFalse(scan(mime="application/vnd.apple.mpegurl").accepts(selected))
        assertFalse(scan(reason="protected_media").accepts(selected))
        assertFalse(scan(reason="waiting_source").accepts(selected))
        assertFalse(scan(extra=""","protected":true""").accepts(selected))
    }

    @Test fun malformedStaleAndProtectedResultsCannotEnableTheAction() {
        val ready="""{"page":"$page","reason":"ready","urls":["$media.mp4"],"types":["video/mp4"]}"""
        assertEquals(1,RemoteDiscovery.decode(ready,page).sources.size)
        assertTrue(RemoteDiscovery.decode(ready,"$page-2").sources.isEmpty())
        for(raw in listOf(null,"null","{}",ready+"x","x".repeat(65537),ready.replace("video/mp4","video/html"),
            ready.replace("[\"video/mp4\"]","[false]"),ready.replace("\"ready\"","\"ready\",\"protected\":\"false\"")))
            assertTrue(RemoteDiscovery.decode(raw,page).sources.isEmpty())
        assertTrue(scan(extra=""","protected":true""").protectedMedia)
    }

    @Test fun staleScanCannotOutliveNavigationSameUrlReloadOrCancellation() {
        val state=RemoteDocumentState()
        state.start(page); state.finish(page,page)
        val document=checkNotNull(state.ticket(page))
        val initial=state.beginScan(document)
        val fresh=state.beginScan(document)
        assertFalse(state.acceptScan(initial,page))
        assertTrue(state.acceptScan(fresh,page))
        assertFalse(state.acceptScan(fresh,page))
        val pending=state.beginScan(document)
        state.cancelScans()
        assertFalse(state.acceptScan(pending,page))
        val old=state.beginScan(document)
        state.start(page); state.finish(page,page)
        assertFalse(state.acceptScan(old,page))
        assertFalse(document.toString().contains(page))
    }
}
