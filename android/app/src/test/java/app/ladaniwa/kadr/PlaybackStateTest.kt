package app.ladaniwa.kadr

import java.io.File
import org.junit.Assert.*
import org.junit.Test

class PlaybackStateTest {
    @Test fun teardownRevokesBridgeOwnerAndRejectsLateCommands() {
        val out=mutableListOf<String>()
        val host=Host(Codec(File("../../App/Bridge.json").readText()),out::add) { _,_-> }
        assertTrue(host.start())
        val hello=parse(out.first()).asJsonObject
        fun send(op:String,seq:Int,value:com.google.gson.JsonObject)=host.receive(
            json("v" to 2,"op" to op,"panel" to hello.str("panel"),"seq" to seq,
                "fence" to 0,"value" to value).toString())
        assertEquals("",send("ready",1,hello.obj("value")))
        assertEquals("",send("stream",2,json("id" to 1,"host" to "appassets.androidplatform.net",
            "url" to CLIP,"time" to 0,"limit" to 0,"wifi" to "fast","pathEpoch" to 1)))
        assertEquals(1L,host.owner)
        val count=out.size
        host.close()
        host.close()
        assertEquals(0L,host.owner)
        assertFalse(host.exit(1L))
        assertFalse(host.idleForLocal)
        assertEquals("state",send("resumeUsage",3,json("id" to 1)))
        assertEquals(count,out.size)
    }

    @Test fun processRestoreRequiresNewOwnershipAndNeverAutoplays() {
        val original=PlaybackState()
        assertTrue(original.stream(7))
        original.checkpoint(12345)
        val restored=PlaybackState(original.snapshot)
        assertEquals(0L,restored.owner)
        assertFalse(restored.canAttach(7))
        assertFalse(restored.canAttach(0))
        assertFalse(restored.stream(1)) // restored, no autoplay
        assertTrue(restored.canAttach(1))
        assertEquals(12345L,restored.position)
        restored.clear()
        assertFalse(restored.canAttach(1))
        assertTrue(restored.stream(2))
        assertEquals(0L,restored.position)
    }

    @Test fun repeatedRecreationKeepsPendingSelectionButRequiresRevalidation() {
        val state=PlaybackState()
        state.select("content://local/document/1",5160)
        state.detach()
        state.detach()
        assertEquals("content://local/document/1",state.snapshot.document)
        assertFalse(state.canAttach(0))
        state.acceptDocument()
        assertTrue(state.canAttach(0))
        assertFalse(state.canAttach(1))
        state.detach()
        assertFalse(state.canAttach(0))
        val restored=PlaybackState(state.snapshot)
        assertEquals(5160L,restored.position)
        assertFalse(restored.canAttach(0))
        restored.clear()
        assertNull(restored.snapshot.document)
    }

    @Test fun conflictingProcessStateDoesNotAcquirePlayback() {
        val restored=PlaybackState(PlaybackSnapshot("content://doc",123L,456L,true))
        assertEquals(PlaybackSnapshot(),restored.snapshot)
        assertFalse(restored.canAttach(0))
        assertFalse(restored.canAttach(1))
    }

    @Test fun resumeUsageRequiresCurrentUninterruptedPause() {
        val state=PlaybackState()
        state.stream(1)
        assertFalse(state.resumeUsage(1))
        state.pauseUsage(1,true)
        assertFalse(state.resumeUsage(2))
        assertTrue(state.resumeUsage(1))
        assertFalse(state.resumeUsage(1))
        state.pauseUsage(1,true)
        state.interrupt()
        assertFalse(state.resumeUsage(1))
        state.pauseUsage(1,false)
        assertFalse(state.resumeUsage(1))
        state.pauseUsage(1,true)
        state.detach()
        state.stream(1)
        assertFalse(state.resumeUsage(1))
    }

    @Test fun retiredPickerCannotCancelSuccessorValidation() {
        val state=PlaybackState()
        val old=state.bindScreen()
        assertTrue(state.retireScreen(old))
        val current=state.bindScreen()
        state.select("content://local/document/2",1500)
        assertFalse(state.ownsScreen(old))
        assertFalse(state.retireScreen(old))
        assertFalse(state.cancelSelection(old))
        assertTrue(state.ownsScreen(current))
        assertEquals("content://local/document/2",state.snapshot.document)
        assertTrue(state.cancelSelection(current))
        assertNull(state.snapshot.document)
    }
}
