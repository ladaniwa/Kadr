package app.ladaniwa.kadr

import org.junit.Assert.*
import org.junit.Test

class PlayerTrackModelsTest {
    private fun audio(id:String,lang:String?=null,label:String?=null,channels:Int=0)=
        TrackDescription(id,label,lang,channels=channels)

    @Test fun equallyDescribedTracksGetStableOrdinalsNotStudioNames() {
        val rows=describeTracks(listOf(audio("a","rus",channels=2), audio("b","ru",channels=2),
            audio("c","en",channels=6).copy(selected=true)), russian=true, text=false)
        assertEquals(listOf("Русский 1","Русский 2","Английский"),rows.map { it.label })
        assertEquals(listOf("Стерео","Стерео","6 каналов"),rows.map { it.detail })
        assertEquals(listOf("c"),rows.filter { it.selected }.map { it.id })
    }

    @Test fun realLabelAndDistinctCommentaryDescribeActualMetadata() {
        val rows=describeTracks(listOf(audio("a","eng","Studio Delta",2),
            audio("b","en","Studio Delta",2).copy(roles=listOf(TrackRole.COMMENTARY))),
            russian=false,text=false)
        assertEquals(listOf("Studio Delta","Studio Delta"),rows.map { it.label })
        assertEquals("English · Stereo", rows[0].detail)
        assertEquals("English · Commentary · Stereo", rows[1].detail)
    }

    @Test fun nonLanguageAndPrivateOrDeceptiveLabelsDoNotEscape() {
        val rows=describeTracks(listOf(audio("a","und","content://provider/private"),
            audio("b","zxx","/storage/emulated/0/private.mkv"),
            audio("c",null,"a".repeat(300)),
            audio("d","en-GB","\u202EStudio\nOne\u2069").copy(roles=listOf(TrackRole.FORCED))),
            russian=false,text=true)
        assertEquals(listOf("Subtitles 1","Subtitles 2","Subtitles 3","Studio One"),rows.map { it.label })
        assertTrue(rows[3].detail.orEmpty().contains("United Kingdom"))
        assertTrue(rows[3].detail.orEmpty().contains("Forced"))
    }

    @Test fun generatedOrdinalsCannotCollideWithActualTitle() {
        val rows=describeTracks(listOf(audio("a",label="Studio"),audio("b",label="Studio"),
            audio("c",label="Studio 1")),russian=false,text=false)
        assertEquals(listOf("Studio 2","Studio 3","Studio 1"),rows.map { it.label })
    }

    @Test fun receiptCannotCrossOwnerDecoderMediaOrTracks() {
        val decoder=Any(); val item=Any(); val tracks=String(charArrayOf('x'))
        fun frame(owner:Long=7, d:Any=decoder, i:Any?=item, t:Any=tracks, commands:Int=3)=
            TrackEpoch(owner,d,i,t,commands)
        val tickets=TrackTickets<Int>()
        val scope=frame(); tickets.bind(scope)
        val token=tickets.token(4)
        assertEquals(token,tickets.token(4))
        assertEquals(4,tickets.resolve(frame(),token))
        assertNull(tickets.resolve(frame(owner=8),token))
        assertNull(tickets.resolve(frame(d=Any()),token))
        assertNull(tickets.resolve(frame(i=Any()),token))
        assertNull(tickets.resolve(frame(t=String(charArrayOf('x'))),token))
        assertNull(tickets.resolve(frame(commands=1),token))
        assertNull(tickets.resolve(scope,""))
        val other=TrackTickets<Int>(); other.bind(scope)
        assertNotEquals(token,other.token(4)); assertNull(other.resolve(scope,token))
        tickets.bind(frame(t=Any())); tickets.bind(scope)
        assertNotEquals(token,tickets.token(4)); assertNull(tickets.resolve(scope,token))
    }

    @Test fun qualityNeedsDistinctCompatibleRealAlternatives() {
        val ladder=listOf(640 to 360,1280 to 720)
        assertTrue(videoLadder(true,true,ladder))
        assertFalse(videoLadder(false,true,ladder))
        assertFalse(videoLadder(true,false,ladder))
        assertFalse(videoLadder(true,true,listOf(640 to 360)))
        assertFalse(videoLadder(true,true,ladder+(-1 to -1)))
        assertFalse(videoLadder(true,true,ladder+(1280 to 720)))
        assertFalse(videoLadder(true,true,listOf(640 to 360,720 to 1280)))
    }

    @Test fun onlyAdvertisedSpeedStepsCanBeApplied() {
        assertEquals(listOf(.5f,.75f,1f,1.25f,1.5f,1.75f,2f),PlayerSpeed.choices)
        assertTrue(PlayerSpeed.choices.all(PlayerSpeed::accepts))
        for (speed in listOf(-1f,0f,.6f,2.5f,Float.NaN,Float.POSITIVE_INFINITY))
            assertFalse(PlayerSpeed.accepts(speed))
    }
}
