package app.ladaniwa.kadr

import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.RectF
import android.os.Build
import android.os.ParcelFileDescriptor
import android.provider.Settings
import android.view.View
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.media3.common.Player
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import kotlin.math.abs

/** Whole-window coordinates. A child can appear to be inside its Compose parent even if both lie under SystemUI. */
@RunWith(AndroidJUnit4::class)
class PlayerWindowRegressionTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val ui=HorizonUi(compose)
    private val inst get()=InstrumentationRegistry.getInstrumentation()
    private val app get()=inst.targetContext
    private fun launch()=ActivityScenario.launch<MainActivity>(checkNotNull(app.packageManager.getLaunchIntentForPackage(app.packageName))).also { ui.select("library") }

    private data class WindowSpace(val safe:RectF,val originX:Int,val originY:Int)
    private fun safe(s:ActivityScenario<MainActivity>,home:Boolean):WindowSpace {
        lateinit var space:WindowSpace
        s.onActivity { a ->
            val decor=a.window.decorView
            val screen=IntArray(2).also(decor::getLocationOnScreen)
            val window=IntArray(2).also(decor::getLocationInWindow)
            val wi=checkNotNull(ViewCompat.getRootWindowInsets(decor))
            val types=WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            val insets=wi.getInsets(types)
            // A home screenshot with the bars hidden cannot validate the reported overlap.
            if(home) {
                assertTrue("test window has a visible status bar",wi.isVisible(WindowInsetsCompat.Type.statusBars()) && insets.top>0)
                assertTrue("test window has a visible navigation bar",wi.isVisible(WindowInsetsCompat.Type.navigationBars()) &&
                    (insets.bottom>0 || insets.left>0 || insets.right>0))
            }
            val rect=RectF((screen[0]+insets.left).toFloat(),(screen[1]+insets.top).toFloat(),
                (screen[0]+decor.width-insets.right).toFloat(),(screen[1]+decor.height-insets.bottom).toFloat())
            assertTrue(rect.width()>0 && rect.height()>0)
            space=WindowSpace(rect,screen[0]-window[0],screen[1]-window[1])
        }
        return space
    }

    private fun inside(space:WindowSpace,node:SemanticsNodeInteraction,label:String):RectF {
        val semantics=node.assertIsDisplayed().fetchSemanticsNode()
        // positionInWindow and measured size, not the clipped bounds returned by boundsInWindow.
        val p=semantics.positionInWindow
        val r=RectF(p.x+space.originX,p.y+space.originY,p.x+space.originX+semantics.size.width,p.y+space.originY+semantics.size.height)
        assertTrue("$label overlaps physical status/navigation/cutout: $r ; safe=${space.safe}",r.width()>0 && r.height()>0 &&
            r.left>=space.safe.left-1 && r.top>=space.safe.top-1 && r.right<=space.safe.right+1 && r.bottom<=space.safe.bottom+1)
        return r
    }

    @Test fun libraryHeadingAndAllNavigationTargetsClearVisibleSystemBars() {
        launch().use { s ->
            ui.await(hasTestTag("screen_library")); ui.await(hasTestTag("nav_bar") or hasTestTag("nav_rail"))
            val mode=InstrumentationRegistry.getArguments().getString("expectNavMode")
            if(mode!=null) {
                // AOSP emulator overlay reports the applied mode (0=three buttons; 2=gesture).
                val res=app.resources; val id=res.getIdentifier("config_navBarInteractionMode","integer","android")
                assertTrue("AOSP navigation mode is observable",id!=0)
                assertEquals("preflight must actually apply the requested navigation mode",mode.toInt(),res.getInteger(id))
            }
            val title=compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading) and
                (hasText("Library") or hasText("Медиатека")) and hasAnyAncestor(hasTestTag("screen_library")))
            inside(safe(s,true),title,"library heading")
            for(tab in listOf("library","sources","traffic","settings")) {
                inside(safe(s,true),ui.node("nav_$tab"),"nav_$tab")
                ui.node("nav_$tab").performTouchInput { click() }
                ui.await(hasTestTag("screen_$tab")); ui.node("nav_$tab").assertIsSelected()
            }
        }
    }

    private fun shell(command:String):String = ParcelFileDescriptor.AutoCloseInputStream(inst.uiAutomation.executeShellCommand(command))
        .bufferedReader().use { it.readText().trim() }

    private fun assertFullscreenBesideTimeline(space:WindowSpace) {
        val timeline=inside(space,ui.node("kadr_player_timeline"),"timeline")
        val button=inside(space,ui.node("kadr_player_fullscreen"),"fullscreen toggle")
        val minimum=48*app.resources.displayMetrics.density
        assertTrue("fullscreen toggle keeps a full 48dp touch target",button.width()>=minimum-1 && button.height()>=minimum-1)
        assertTrue("fullscreen belongs at the right of the bottom timeline: button=$button timeline=$timeline safe=${space.safe}",
            button.centerY()>space.safe.centerY() && timeline.right<=button.left+1 &&
                abs(timeline.centerY()-button.centerY())<=1f)
    }

    @Test fun fullscreenChangesOrientationWithSensorLockedWithoutReplacingOrResumingPausedDecoder() {
        val system=Settings.System.ACCELEROMETER_ROTATION
        val stored=Settings.System.getString(app.contentResolver,system)
        // Never change the owner's physical device. An already manually locked handset may run this test unchanged.
        val disposable=Build.HARDWARE in setOf("ranchu","goldfish") &&
            InstrumentationRegistry.getArguments().getString("disposableAvd")=="true"
        assumeTrue("use an explicitly disposable AVD or manually rotation-locked handset",disposable || stored=="0")
        try {
            if(stored!="0") shell("settings put system accelerometer_rotation 0")
            assertEquals("the sensor rotation lock is active","0",Settings.System.getString(app.contentResolver,system))
            launch().use { s ->
                var before=0; s.onActivity { before=it.requestedOrientation; it.requestedOrientation=ActivityInfo.SCREEN_ORIENTATION_PORTRAIT }
                try {
                    s.awaitStatus("portrait before opening the player") { it.resources.configuration.orientation==Configuration.ORIENTATION_PORTRAIT }
                    ui.click("play_demo",scroll=true)
                    s.awaitStatus("demo first frame in the real player") { it.player?.isPlaying==true && it.rendered }
                    ui.playerClick("play_pause"); s.awaitStatus("user paused") { it.player?.playWhenReady==false }
                    lateinit var original:Player; var total=0L
                    s.onActivity { original=checkNotNull(it.player); total=original.duration }
                    ui.playerSeek(5_000,total); s.awaitStatus("seek really reached 5 s") { it.player===original && abs(original.currentPosition-5_000)<400 }
                    val item=checkNotNull(scenarioItem(s)); var mark=0L; s.onActivity { mark=original.currentPosition }
                    for(landscape in listOf(true,false)) {
                        ui.revealPlayer()
                        assertFullscreenBesideTimeline(safe(s,false))
                        ui.node("kadr_player_fullscreen").assertIsEnabled().performTouchInput { click() }
                        s.awaitStatus("explicit button changed window, without moving the phone") {
                            ((it.resources.configuration.orientation==Configuration.ORIENTATION_LANDSCAPE)==landscape) && it.deck.isLaidOut &&
                                ((it.deck.width>it.deck.height)==landscape) && it.deck.isShown
                        }
                        s.onActivity {
                            assertSame("same decoder",original,it.player); assertSame("same item",item,original.currentMediaItem)
                            assertFalse("pause state survived",original.playWhenReady); assertEquals("position survived",mark,original.currentPosition)
                            if(!landscape) assertEquals("pre-fullscreen orientation restored",ActivityInfo.SCREEN_ORIENTATION_PORTRAIT,it.requestedOrientation)
                        }
                        ui.revealPlayer(); val space=safe(s,false)
                        val tags=mutableListOf("back","tracks","speed","more")
                        if(app.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) tags.add("pip")
                        for(name in tags) {
                            val rect=inside(space,ui.node("kadr_player_$name"),"top control $name")
                            assertTrue("$name should be in the top chrome, not a menu",rect.centerY()<space.safe.centerY())
                        }
                        assertFullscreenBesideTimeline(space)
                        ui.node("kadr_player_fullscreen").assert(
                            hasContentDescription(if(landscape) "Exit fullscreen" else "Fullscreen in landscape") or
                                hasContentDescription(if(landscape) "Выйти из полноэкранного режима" else "Во весь экран в горизонтальном режиме"))
                        ui.node("kadr_player_menu").assertDoesNotExist()
                        ui.node("kadr_player_quality_button").assertDoesNotExist() // one real quality in the bundled MP4
                    }
                    ui.playerClick("back"); s.awaitStatus("normal home restored") { !it.deck.isShown && it.home.isShown && it.player==null }
                } finally { s.onActivity { it.requestedOrientation=before } }
            }
        } finally {
            if(stored!="0" && disposable) {
                if(stored==null) shell("settings delete system accelerometer_rotation")
                else shell("settings put system accelerometer_rotation ${stored.toInt()}")
                assertEquals("original AVD setting restored",stored,Settings.System.getString(app.contentResolver,system))
            }
        }
    }
    private fun scenarioItem(s:ActivityScenario<MainActivity>):androidx.media3.common.MediaItem? {
        var result:androidx.media3.common.MediaItem?=null; s.onActivity { result=it.player?.currentMediaItem }; return result
    }
}
