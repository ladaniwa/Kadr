package app.ladaniwa.kadr

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** A synthetic black-frame + silent four-AAC MP4. UI and actual selected Format.id must agree. */
@RunWith(AndroidJUnit4::class)
@androidx.annotation.OptIn(markerClass=[UnstableApi::class])
class LocalAudioStudioTest {
    @get:Rule val compose=createEmptyComposeRule()

    @Test @SdkSuppress(minSdkVersion=29)
    fun fourNamesResolveAfterSafImportAndChooseTheCorrespondingDecoderTrack() {
        val ui=HorizonUi(compose)
        DurableSafChecks(compose).withTrackDocument("track-names-chapters-probe.mp4") { scenario,doc ->
            lateinit var player:ExoPlayer
            lateinit var item:MediaItem
            scenario.onActivity { player=checkNotNull(it.player); item=checkNotNull(player.currentMediaItem) }
            ui.playerClick("tracks")
            val audioRow=SemanticsMatcher("selectable audio track") {
                it.config.getOrNull(SemanticsProperties.TestTag)?.startsWith("kadr_player_audio_")==true
            }
            fun row(name:String):SemanticsMatcher {
                val text=hasText(name) or hasContentDescription(name,substring=true)
                return audioRow and (text or hasAnyDescendant(text))
            }
            for(name in listOf("Kravec","NovaFilm","LostFilm","Original")) ui.await(row(name))
            assertEquals(4,compose.onAllNodes(audioRow).fetchSemanticsNodes().size)
            ui.node("kadr_player_subtitles").assertDoesNotExist()
            ui.node("kadr_player_quality").assertDoesNotExist()
            val target=compose.onNode(row("LostFilm"))
            if(!target.isDisplayed()) target.performScrollTo()
            target.assertIsEnabled().performClick()
            scenario.awaitStatus("LostFilm is the selected Russian AAC id=4, not merely a checked UI row") { a ->
                a.player===player && player.currentMediaItem===item && item.localConfiguration?.uri==doc &&
                    !player.playWhenReady && player.currentTracks.groups.filter { it.type==C.TRACK_TYPE_AUDIO }.any { group ->
                        (0 until group.length).any { i -> group.isTrackSelected(i) && group.getTrackFormat(i).let { f ->
                            f.id=="4" && f.language in setOf("ru","rus")
                        } }
                    }
            }
        }
    }
}
