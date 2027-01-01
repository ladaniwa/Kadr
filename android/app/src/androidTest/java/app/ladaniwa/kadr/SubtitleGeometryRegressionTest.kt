package app.ladaniwa.kadr

import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import android.view.View
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor

/** The reported bug involved actual decoded native glyphs in the letterbox and over the timeline. */
@RunWith(AndroidJUnit4::class)
@androidx.annotation.OptIn(markerClass=[UnstableApi::class])
class SubtitleGeometryRegressionTest {
    @get:Rule val compose=createEmptyComposeRule()
    private val ui=HorizonUi(compose)
    private val cue="Kadr test: blue rectangle.\nKeep captions in the frame."

    private fun screenRect(view:View):Rect {
        val p=IntArray(2).also(view::getLocationOnScreen)
        return Rect(p[0],p[1],p[0]+view.width,p[1]+view.height)
    }

    /** Isolate the actual Media3 subtitle Canvas; no video/overlay pixels can satisfy this check. */
    private fun painted(view:View):Rect? {
        if(!view.isShown || view.width<=1 || view.height<=1) return null
        val factor=minOf(1f,560f/maxOf(view.width,view.height))
        val bitmap=Bitmap.createBitmap(maxOf(1,(view.width*factor).toInt()),
            maxOf(1,(view.height*factor).toInt()),Bitmap.Config.ARGB_8888)
        try {
            val canvas=Canvas(bitmap)
            canvas.scale(factor,factor)
            view.draw(canvas)
            val pixels=IntArray(bitmap.width*bitmap.height)
            bitmap.getPixels(pixels,0,bitmap.width,0,0,bitmap.width,bitmap.height)
            var l=bitmap.width; var t=bitmap.height; var r=-1; var b=-1
            for(y in 0 until bitmap.height) for(x in 0 until bitmap.width) {
                if(Color.alpha(pixels[y*bitmap.width+x])>60) {
                    l=minOf(l,x); t=minOf(t,y); r=maxOf(r,x); b=maxOf(b,y)
                }
            }
            if(r<l || b<t) return null
            val local=screenRect(view)
            return Rect(local.left+floor(l/factor).toInt(),local.top+floor(t/factor).toInt(),
                local.left+ceil((r+1)/factor).toInt(),local.top+ceil((b+1)/factor).toInt())
        } finally { bitmap.recycle() }
    }

    private fun rotate(s:ActivityScenario<MainActivity>,landscape:Boolean) {
        s.onActivity { it.requestedOrientation=if(landscape) ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
                                               else ActivityInfo.SCREEN_ORIENTATION_PORTRAIT }
        s.awaitStatus("real video window has requested orientation") {
            (it.resources.configuration.orientation==Configuration.ORIENTATION_LANDSCAPE)==landscape &&
                (it.deck.width>it.deck.height)==landscape && it.deck.isShown &&
                it.deck.width>0 && it.deck.height>0
        }
    }

    private fun inspect(s:ActivityScenario<MainActivity>,p:ExoPlayer,what:String) {
        ui.revealPlayer()
        val tags=listOf("time","timeline","rewind","play_pause","forward","toolbar").map { "kadr_player_$it" }
        for(tag in tags) ui.await(hasTestTag(tag))
        compose.waitForIdle()
        s.awaitStatus("$what: actual paused two-line cue painted after layout") {
            it.player===p && !p.playWhenReady && p.currentCues.cues.any { c -> c.text?.toString()?.replace("\r\n","\n")==cue } &&
                !it.subtitles.isLayoutRequested && painted(it.subtitles)!=null
        }
        lateinit var movie:Rect
        lateinit var layer:Rect
        lateinit var ink:Rect
        var dx=0; var dy=0
        s.onActivity { a ->
            val deck=screenRect(a.deck)
            movie=screenRect(a.video)
            assertTrue(movie.intersect(deck))
            layer=screenRect(a.subtitles)
            ink=checkNotNull(painted(a.subtitles))
            val origin=IntArray(2).also(a.window.decorView::getLocationOnScreen)
            val window=IntArray(2).also(a.window.decorView::getLocationInWindow)
            dx=origin[0]-window[0]; dy=origin[1]-window[1]
            val expectedScale=InstrumentationRegistry.getArguments().getString("expectSubtitleFontScale")?.toFloat()
            if(expectedScale!=null) assertEquals("AVD actually uses requested system font scale",
                expectedScale,a.resources.configuration.fontScale,.03f)
        }
        assertTrue("$what: native subtitle layer lies inside displayed video: layer=$layer movie=$movie",movie.contains(layer))
        assertTrue("$what: actual glyphs lie within movie: ink=$ink movie=$movie",movie.contains(ink))
        assertTrue("$what: real two-line text has nontrivial paint height",ink.height()>4)
        assertTrue("$what: two-line glyphs never consume most of the movie",ink.height()<=movie.height()*.56f)
        for(tag in tags) {
            val n=ui.node(tag).assertIsDisplayed().fetchSemanticsNode()
            val pos=n.positionInWindow
            val control=Rect(floor(pos.x+dx).toInt(),floor(pos.y+dy).toInt(),
                ceil(pos.x+dx+n.size.width).toInt(),ceil(pos.y+dy+n.size.height).toInt())
            assertFalse("$what: painted subtitle intersects $tag: $ink vs $control",Rect.intersects(ink,control))
        }
        InstrumentationRegistry.getInstrumentation().addResults(android.os.Bundle().apply {
            putString("captionGeometry_$what","video=$movie layer=$layer paint=$ink")
        })
    }

    @Test @SdkSuppress(minSdkVersion=29)
    fun decodedTwoLineCaptionsStayInsideMovieAndClearControls() {
        DurableSafChecks(compose).withTrackDocument("subtitle-geometry-probe.mp4") { s,doc ->
            var before=0
            s.onActivity { before=it.requestedOrientation }
            try {
                rotate(s,false)
                lateinit var p:ExoPlayer; lateinit var item:MediaItem
                var duration=0L
                s.onActivity { p=checkNotNull(it.player); item=checkNotNull(p.currentMediaItem); duration=p.duration }
                ui.playerSeek(12_000,duration)
                s.awaitStatus("actual seek to the fixture's active caption") { abs(p.currentPosition-12_000L)<350 }
                ui.playerClick("tracks")
                val tagged=SemanticsMatcher("English embedded subtitle choice") {
                    it.config.getOrNull(SemanticsProperties.TestTag)?.startsWith("kadr_player_subtitles_")==true
                }
                val english=hasText("English",substring=true) or hasText("Английский",substring=true)
                val choice=tagged and (english or hasAnyDescendant(english))
                ui.await(choice)
                compose.onNode(choice).also {
                    if(!it.isDisplayed()) it.performScrollTo()
                    it.assertIsEnabled().performClick()
                }
                s.awaitStatus("selected actual text track") {
                    p.currentTracks.groups.any { g -> g.type==C.TRACK_TYPE_TEXT &&
                        (0 until g.length).any { i -> g.isTrackSelected(i) } }
                }
                ui.click("kadr_player_menu_close")
                ui.playerClick("play_pause")
                s.awaitStatus("Media3 delivered exact original two-line subtitle from SAF file") {
                    it.player===p && p.isPlaying && p.currentCues.cues.any { c -> c.text?.toString()?.replace("\r\n","\n")==cue } &&
                        painted(it.subtitles)!=null
                }
                ui.playerClick("play_pause")
                s.awaitStatus("paused at the active cue") { !p.playWhenReady }
                var at=0L
                s.onActivity { at=p.currentPosition }
                fun same()=s.onActivity {
                    assertSame(p,it.player)
                    assertSame(item,p.currentMediaItem)
                    assertEquals(doc,item.localConfiguration?.uri)
                    assertFalse(p.playWhenReady)
                    assertTrue(abs(p.currentPosition-at)<400)
                }
                inspect(s,p,"portraitFit"); same()
                ui.playerClick("more"); ui.click("kadr_player_fit")
                inspect(s,p,"portraitFill"); same()
                ui.playerClick("more"); ui.click("kadr_player_fit")
                rotate(s,true)
                inspect(s,p,"landscapeFit"); same()
                ui.playerClick("more"); ui.click("kadr_player_fit")
                inspect(s,p,"landscapeFill"); same()
                rotate(s,false)
                ui.playerClick("back")
                s.awaitStatus("decoder retired after real viewing") { it.player==null }
            } finally { s.onActivity { it.requestedOrientation=before } }
        }
    }
}
