package app.ladaniwa.kadr

import com.google.gson.*
import java.io.File
import org.junit.Assert.*
import org.junit.Test

class HostTest {
    @Test fun localViewerDoesNotAcquireOrLeakBridgeOwnership() {
        val out=mutableListOf<JsonObject>()
        val effects=mutableListOf<String>()
        val host=Host(Codec(File("../../App/Bridge.json").readText()),{ out.add(parse(it).asJsonObject) }) { op,id ->
            effects.add("$op/$id")
        }
        assertFalse(host.idleForLocal)
        assertTrue(host.start())
        var seq=0
        fun cmd(op:String,value:JsonObject)=json("v" to 2,"op" to op,"panel" to out.first().str("panel"),
            "seq" to ++seq,"fence" to 0,"value" to value).toString()
        fun stream(id:Int,url:String=CLIP)=cmd("stream",json("host" to "appassets.androidplatform.net",
            "url" to url,"id" to id,"time" to 0,"wifi" to "fast","pathEpoch" to 1,"limit" to 0))
        assertEquals("",host.receive(cmd("ready",out.first().obj("value"))))
        assertTrue(host.idleForLocal)
        host.localExclusive=true
        assertEquals("unsupported",host.receive(stream(1)))
        assertEquals("ownership",out.last().str("type"))
        assertEquals(0,out.last().obj("value").obj("owner").size())
        assertEquals(0L,host.owner)
        assertTrue(effects.isEmpty())
        host.localExclusive=false
        // Native content URI must remain unrepresentable as a panel stream.
        assertNotEquals("",host.receive(stream(2,"content://test/document/clip")))
        assertTrue(effects.isEmpty())
        assertEquals("",host.receive(stream(3)))
        assertFalse(host.idleForLocal)
        assertEquals(listOf("stream/3"),effects)
        assertEquals("",host.receive(cmd("stop",json("id" to 3))))
        assertTrue(host.idleForLocal)
    }
    @Test fun ownerAndIngress() {
        val out=mutableListOf<JsonObject>()
        val effects=mutableListOf<String>()
        lateinit var host:Host
        var seq=0
        fun cmd(op:String,v:JsonObject)=json("v" to 2,"op" to op,"panel" to out.first().str("panel"),
            "seq" to ++seq,"fence" to 0,"value" to v)
        fun stream(id:Int,epoch:Int=1)=cmd("stream",json("host" to "appassets.androidplatform.net",
            "url" to CLIP,"id" to id,"time" to 0,"wifi" to "fast","pathEpoch" to epoch,"limit" to 0))
        host=Host(Codec(File("../../App/Bridge.json").readText()),{ out.add(parse(it).asJsonObject) }) { op,id ->
            effects.add("$op/$id")
            assertEquals("state",host.receive("{}"))
        }
        assertTrue(host.start())
        assertEquals("",host.receive(cmd("ready",out.first().obj("value")).toString()))
        assertEquals(listOf("hello","stores","init","path"),out.map{it.str("type")})
        // Offline host has no TrafficStats producer: don't manufacture a measured zero.
        assertEquals("off",out.last().obj("value").str("kind"))
        assertEquals("unsupported",host.receive(cmd("counters",json()).toString()))
        assertEquals(listOf("hello","stores","init","path"),out.map{it.str("type")})
        assertEquals("schema",host.receive(out.last().toString()))
        assertEquals("version",host.receive(stream(1).apply {addProperty("v",1)}.toString()))
        assertEquals("session",host.receive(stream(1).apply {addProperty("panel","12345678-ABCD-ABCD-ABCD-123456789ABC")}.toString()))
        assertEquals("stale",host.receive(stream(1,0).toString()))
        val staleFence=stream(1).apply { addProperty("fence",2) }
        val sent=out.size
        assertEquals("stale",host.receive(staleFence.toString()))
        assertEquals(sent,out.size)
        assertTrue(effects.isEmpty())
        assertEquals("",host.receive(stream(1).toString()))
        assertEquals(1L,out.last().obj("value").obj("owner").num("id"))
        assertEquals("unsupported",host.receive(stream(2).apply {
            obj("value").addProperty("url","$ORIGIN/other.mp4")
        }.toString()))
        assertEquals(1L,host.owner)
        assertEquals("",host.receive(stream(3).toString()))
        assertFalse(host.exit(1))
        assertEquals("stale",host.receive(cmd("stop",json("id" to 1)).toString()))
        assertEquals("stale",host.receive(cmd("pauseUsage",json("webSession" to 1,"documentID" to 7)).toString()))
        val fromPage=stream(4).apply {
            obj("value").apply { addProperty("fromPage",true); addProperty("siteHost","example.org")
                addProperty("episode",""); addProperty("sourceSession",1); add("pageURL",json("resumable" to false)) }
        }
        assertEquals("schema",host.receive(fromPage.toString()))
        fromPage.obj("value").addProperty("pageURL","")
        assertEquals("unsupported",host.receive(fromPage.toString()))
        assertEquals(3L,host.owner)
        assertTrue(host.exit(3,true))
        val stop=cmd("stop",json("id" to 3)).toString()
        assertEquals("",host.receive(stop))
        assertEquals("sequence",host.receive(stop))
        assertEquals(0L,host.owner)
        assertEquals(listOf("stream/1","stream/3","stop/3"),effects)
        host.close()
        assertEquals("state",host.receive(stream(5).toString()))
    }
}

// Replay the exact bytes from the Kotlin host in the browser integration test.
class TranscriptTest {
    @Test fun panelTranscript() {
        val out=mutableListOf<JsonObject>()
        val host=Host(Codec(File("../../App/Bridge.json").readText()),{ out.add(parse(it).asJsonObject) }) { _,_-> }
        assertTrue(host.start())
        var seq=0
        fun send(op:String,value:JsonObject) {
            val m=json("v" to 2,"op" to op,"value" to value,"panel" to out.first().str("panel"),"seq" to ++seq,"fence" to 0)
            out.add(m)
            assertEquals("",host.receive(m.toString()))
        }
        send("ready",out.first().obj("value"))
        for(id in 1..2) {
            send("stream",json("id" to id,"host" to "appassets.androidplatform.net","url" to CLIP,
                "time" to 0,"limit" to 0,"wifi" to "fast","pathEpoch" to 1))
            assertTrue(host.exit(id.toLong(),id==2))
            send("stop",json("id" to id))
        }
        File("build/host.json").writeText(out.toString())
    }
}
