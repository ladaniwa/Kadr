package app.ladaniwa.kadr

import com.google.gson.*
import java.io.File
import org.junit.Assert.*
import org.junit.Test

class ContractTest {
    private val codec = Codec(File("../../App/Bridge.json").readText())
    private fun steps() = JsonParser.parseString(File("../../tests/lifecycle.json").readText()).asJsonArray
    @Test fun vectors() {
        val cases = JsonParser.parseString(File("build/vectors.json").readText()).asJsonArray
        assertEquals(982, cases.size())
        cases.forEachIndexed { index, row ->
            val (direction, key, payload, expected) = row.asJsonArray.toList()
            assertEquals("$index $direction $key", expected.asBoolean,
                codec.valid(direction.asString, key.asString, payload))
        }
    }
    @Test fun appTrafficIsOptInAndLossless() {
        val value=parse("""{"status":"available","epoch":1,"rxBytes":{"hi":2097152,"lo":1},"txBytes":{"hi":4294967295,"lo":4294967295}}""").asJsonObject
        val envelope=json("v" to 2,"panel" to "12345678-ABCD-ABCD-ABCD-123456789ABC","seq" to 4,
            "fence" to 0,"type" to "appTraffic","value" to value)
        val caps=setOf("core","appTrafficV1")
        assertEquals("unsupported",codec.inspect(envelope,setOf("core","playback")))
        assertEquals("",codec.inspect(envelope,caps))
        fun words(key:String):ULong = value.obj(key).run { (num("hi").toULong() shl 32) or num("lo").toULong() }
        assertEquals(9007199254740993uL,words("rxBytes"))
        assertEquals(ULong.MAX_VALUE,words("txBytes"))
        // A decoder is not a producer. Keep the offline host's actual offer exact.
        val sent=mutableListOf<JsonObject>()
        val host=Host(codec,{ sent.add(parse(it).asJsonObject) }) { _,_ -> }
        assertTrue(host.start())
        assertEquals(listOf("core","playback"),sent.single().obj("value").getAsJsonArray("capabilities").map { it.asString })
    }
    @Test fun malformed() {
        for (raw in listOf("{\"x\":1,\"x\":2}", "{a:NaN}", "[]{}", "[".repeat(50)+"]".repeat(50), "1e99999"))
            assertTrue(runCatching { parse(raw) }.isFailure)
    }
    @Test fun delayedOwnership() {
        val machine=Session(codec,"https://example.org/clip.mp4") { _,_ -> }
        val rows=JsonParser.parseString(File("../../tests/ownership.json").readText()).asJsonArray
        rows.forEachIndexed { index,row ->
            val step=row.asJsonObject
            assertEquals("envelope $index",step.str("expect"),machine.apply(step.obj("packet")))
        }
        assertEquals(2L,machine.owner)
    }
    @Test fun lifecycle() {
        val effects = mutableListOf<String>()
        val machine = Session(codec,"https://example.org/clip.mp4") { op,id -> effects.add("$op/$id") }
        steps().forEachIndexed { index, entry ->
            val row=entry.asJsonObject
            val result = if (row.has("packet")) machine.apply(row.obj("packet"))
                else machine.intent(row.str("intent"),row.obj("value"))
            assertEquals("step $index",row.str("expect"),result)
        }
        assertEquals(listOf("stream/2","stream/3","pauseUsage/3","clear/3","save/0"),effects)
    }
}
