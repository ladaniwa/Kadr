package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test

class RemoteHandoffTest {
    private val page="https://Site.Example.org:443/watch?session=opaque-987"
    private val media="https://cdn.example.org/stream.m3u8?token=opaque-987"
    private val cdn="https://cdn.example.org"

    @Test fun crossOriginRequiresExactConsentAndOneDecoder() {
        val target=RemoteTarget(page,media)
        val offer=checkNotNull(RemoteLease.Offer.create(target))
        assertEquals("https://site.example.org",offer.pageOrigin)
        assertEquals(cdn,offer.mediaOrigin)
        assertFalse(offer.toString().contains("opaque-987"))
        assertTrue(offer.crossOrigin)
        assertNull(offer.grant(false,null))
        assertNull(offer.grant(true,"https://cdn.example.org.other.org"))
        val lease=checkNotNull(offer.grant(false,cdn))
        assertFalse(lease.meteredAllowed())
        assertFalse(lease.claim(RemoteTarget(page,media)))
        assertTrue(lease.claim(target))
        val approved=checkNotNull(lease.approvedOrigins(target))
        assertEquals(setOf("https://site.example.org",cdn),approved)
        val gate=KadrRemoteOrigins.approved(page,media,approved)
        assertTrue(gate.permitsHost("cdn.example.org"))
        assertFalse(gate.permitsHost("other.example.org"))
        val failure=assertThrows(KadrRemoteFailure::class.java) {
            gate.requireResource("https://other.example.org/segment.ts?token=opaque-987")
        }
        assertEquals("origin_consent_required",failure.message)
        assertEquals(RemoteEnd.ORIGIN_REQUIRED,remoteFailureReason(failure.message,true))
        assertNull(lease.approvedOrigins(RemoteTarget(page,media)))
        assertFalse(lease.claim(target))
        lease.close()
        assertNull(lease.approvedOrigins(target))
        assertNull(offer.grant(true,cdn))
    }

    @Test fun cancelledOrSuspendedPromptCannotIssueALease() {
        val target=RemoteTarget(page,media)
        val offer=checkNotNull(RemoteLease.Offer.create(target))
        offer.cancel()
        assertNull(offer.grant(true,cdn))
        assertFalse(RemoteLease(true).claim(target))
        val retry=checkNotNull(RemoteLease.Offer.create(target))
        assertNull(retry.grant(true,null))
    }

    @Test fun sameOriginCanUseExplicitBrowserSelectionButNotAnotherMediaUrl() {
        val target=RemoteTarget(page,"https://site.example.org/video.mp4")
        val offer=checkNotNull(RemoteLease.Offer.create(target))
        assertFalse(offer.crossOrigin)
        assertNull(offer.grant(true,null))
        val lease=checkNotNull(offer.grant(true,offer.mediaOrigin))
        assertTrue(lease.claim(target))
        assertTrue(lease.meteredAllowed())
        assertNull(lease.approvedOrigins(RemoteTarget(page,media)))
        lease.close()
        assertFalse(lease.meteredAllowed())
    }

    @Test fun rejectNonPublicAndUnsupportedInputsBeforeShowingOriginPrompt() {
        for(raw in listOf("http://site.example.org/video.mp4","https://192.168.0.1/v.mp4",
            "https://[::1]/a.mp4","https://user@site.example.org/a.mp4","file:///video.mp4",
            "https://cdn.example.org:8443/v.mp4","https://cdn.example.org/page.html")) {
            assertNull(RemoteLease.Offer.create(RemoteTarget(page,raw)))
        }
        assertNull(RemoteLease.Offer.create(RemoteTarget("https://localhost/watch",media)))
    }

    @Test fun fallbackKeepsPageOnlyWhenNetworkPolicyStillMatches() {
        for(reason in listOf(RemoteEnd.FAILED,RemoteEnd.ORIGIN_REQUIRED,RemoteEnd.CLOSED)) {
            assertTrue(reason.keepPage(false,false))
            assertTrue(reason.keepPage(true,true))
            assertFalse(reason.keepPage(true,false))
            assertFalse(reason.keepPage(null,true))
            assertFalse(reason.retry)
        }
        assertFalse(RemoteEnd.NETWORK.keepPage(false,true))
        assertTrue(RemoteEnd.NETWORK.retry)
        assertTrue(RemoteEnd.BACKGROUND.retry)
        assertEquals(RemoteEnd.FAILED,remoteFailureReason("protected_media",true))
        assertEquals(RemoteEnd.FAILED,remoteFailureReason("http_404",true))
    }
}
