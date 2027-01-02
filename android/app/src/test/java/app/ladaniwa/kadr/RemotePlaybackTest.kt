package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test

class RemotePlaybackTest {
    private fun target()=RemoteTarget("https://example.org/","https://example.org/test.mp4?opaque")

    @Test fun recoverableNetworkFailureRetainsPositionButPolicyAndFormatRejectionDoNotRetry() {
        assertEquals(RemoteEnd.NETWORK,remoteFailureReason("offline",false))
        assertEquals(RemoteEnd.NETWORK,remoteFailureReason("metered",false))
        assertEquals(RemoteEnd.NETWORK,remoteFailureReason(null,true))
        assertEquals(RemoteEnd.UNSUPPORTED,remoteFailureReason("protected_media",true))
        assertEquals(RemoteEnd.UNSUPPORTED,remoteFailureReason("unsupported_type",true))
        assertEquals(RemoteEnd.FAILED,remoteFailureReason("tls",true))
        assertEquals(RemoteEnd.FAILED,remoteFailureReason(null,false))
    }

    @Test fun independentOwnerAndNoSavedSecrets() {
        val state=PlaybackState()
        val first=target()
        state.beginRemote(first)
        assertTrue(state.active && state.exclusive && state.canAttach(0))
        assertFalse(state.canAttach(1))
        assertThrows(IllegalStateException::class.java) { state.stream(1) }
        assertThrows(IllegalStateException::class.java) { state.requestLibrary("a",0) }
        state.checkpoint(4400L)
        assertEquals(4400L,first.position)
        assertEquals(PlaybackSnapshot(),state.snapshot)
        assertFalse(first.toString().contains("opaque"))
        assertFalse(PlaybackState(state.snapshot).active)
        state.detach()
        assertNull(state.remote)
        assertFalse(state.active || state.exclusive)
        state.beginRemote(first)
        assertEquals(4400L,state.position)
        state.clear()
        state.requestLibrary("a",0)
        assertThrows(IllegalStateException::class.java) { state.beginRemote(target()) }
    }

    @Test fun backgroundAndReplacementRevokeEvenWithConsent() {
        val lease=RemoteLease(true)
        assertTrue(lease.allows(true,true))
        assertFalse(lease.allows(false,false))
        lease.close()
        assertFalse(lease.allows(true,false))
        assertFalse(lease.meteredAllowed())
        val next=RemoteLease(false)
        assertTrue(next.allows(true,false))
        assertFalse(next.allows(true,true))
        assertFalse(next.meteredAllowed())
        assertFalse(lease.allows(true,true))
    }

    @Test fun browserCannotBorrowADecoderAndAStaleLeaseCannotReopen() {
        val state=PlaybackState()
        state.reserveBrowser()
        assertFalse(state.active || state.canAttach(0))
        assertTrue(state.exclusive)
        assertThrows(IllegalStateException::class.java) { state.picker(true) }
        val source=target()
        state.beginRemote(source)
        state.detach()
        assertFalse(state.active || state.exclusive)
        assertTrue(state.stream(9))
        assertThrows(IllegalStateException::class.java) { state.beginRemote(source) }
    }
}
