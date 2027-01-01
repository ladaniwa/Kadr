package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test

class RemoteBrowsingPolicyTest {
    private val one="https://video.example.org"
    private val two="https://login.example.net"
    @Test fun grantsAreExplicitAndSubresourcesDoNotApproveTopLevelDestination() {
        val policy=RemoteBrowsingPolicy()
        assertTrue(policy.approve("$one/watch"))
        assertTrue(policy.allows("$one/login","POST",true))
        assertFalse(policy.allows("$two/sign-in","POST",true))
        assertFalse(policy.allows("$two/sign-in","GET",true))
        assertTrue(policy.allows("$two/styles.css","GET",false))
        assertFalse(policy.allows("$two/sign-in","GET",true))
        assertTrue(policy.approve("$two/sign-in"))
        assertTrue(policy.allows("$two/sign-in","POST",true))
        policy.clear()
        assertFalse(policy.allows(one,"GET",true))
        assertFalse(policy.allows(two,"GET",false))
    }
    @Test fun unsafeDestinationsFailForNavigationAndResources() {
        val policy=RemoteBrowsingPolicy()
        policy.approve(one)
        for(raw in listOf("http://video.example.org/", "https://127.0.0.1/", "https://host.local/path", "https://appassets.androidplatform.net/assets/Panel.html", "file:///etc/passwd", "https://video.example.org:8443/")) {
            assertFalse(raw,policy.approve(raw))
            assertFalse(raw,policy.allows(raw,"GET",false))
        }
        assertFalse(policy.allows(one,"CONNECT",false))
    }
    @Test fun topLevelFragmentIsOnlyBrowserStateAndTypingMayOmitScheme() {
        assertEquals("$one/watch#episode",RemoteBrowsingPolicy.input("video.example.org/watch#episode"))
        assertEquals(one,RemoteBrowsingPolicy.origin("$one/watch#episode"))
        assertNull(RemoteBrowsingPolicy.input("http://video.example.org/"))
        assertNull(RemoteBrowsingPolicy.origin("$one/#bad%0Afragment"))
    }
}
