package app.ladaniwa.kadr

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.AppOpsManager
import android.app.Notification
import android.app.NotificationManager
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.media.AudioManager
import android.media.session.MediaSessionManager
import android.os.Process
import android.os.SystemClock
import android.view.KeyEvent
import android.view.View
import android.view.accessibility.AccessibilityNodeInfo
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import kotlin.math.abs

/** Real controls on top of the actual Media3 surface, not a standalone Compose preview or fake Player. */
@RunWith(AndroidJUnit4::class)
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
class PlayerOverlayTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val ui = HorizonUi(compose)
    private val inst get() = InstrumentationRegistry.getInstrumentation()
    private val app get() = inst.targetContext
    private val root = "kadr_player_overlay"
    private fun wait(label: String, timeout: Long = 12_000L, predicate: () -> Boolean) {
        val until = SystemClock.elapsedRealtime() + timeout
        while (!predicate()) {
            assertTrue(label, SystemClock.elapsedRealtime() < until)
            SystemClock.sleep(65)
        }
    }
    private fun launch() = ActivityScenario.launch<MainActivity>(checkNotNull(app.packageManager.getLaunchIntentForPackage(app.packageName))).also { ui.select("library") }
    private fun startDemo(s: ActivityScenario<MainActivity>) {
        ui.click("play_demo", scroll = true)
        s.awaitStatus("actual first frame, prepared movie, playing under foreground ownership") {
            it.rendered && it.deck.isShown && it.deck.keepScreenOn && it.player?.isPlaying == true
        }
    }
    private fun pause(s: ActivityScenario<MainActivity>) {
        ui.playerClick("play_pause")
        s.awaitStatus("movie paused by the real on-screen control") { it.rendered && it.player?.playWhenReady == false }
    }
    private fun rotate(s: ActivityScenario<MainActivity>, toLandscape: Boolean) {
        s.onActivity { it.requestedOrientation = if (toLandscape) ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE else ActivityInfo.SCREEN_ORIENTATION_PORTRAIT }
        s.awaitStatus("foreground surface matches requested orientation") {
            val landscape = it.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
            it.deck.width > 0 && it.deck.height > 0 && landscape == toLandscape && (it.deck.width > it.deck.height) == toLandscape
        }
    }
    private fun physical(name: String) = ui.node("kadr_player_$name").assertIsDisplayed().assertIsEnabled().performTouchInput { click() }
    private fun closeSheet() { if (ui.has("kadr_player_menu")) ui.click("kadr_player_menu_close") }
    private fun back() = inst.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
    private fun shot(name: String) {
        if (InstrumentationRegistry.getArguments().getString("captureScreens") != "true") return
        val dir=File(app.cacheDir, "horizon-ui-qa"); assertTrue(dir.isDirectory || dir.mkdirs())
        val bitmap=checkNotNull(inst.uiAutomation.takeScreenshot())
        try { File(dir,"player-$name.png").outputStream().use { assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it)) } }
        finally { bitmap.recycle() }
    }
    private fun assertControlInside(tag: String) {
        val bounds=ui.node(tag).assertIsDisplayed().fetchSemanticsNode().boundsInRoot
        val whole=ui.node(root).assertIsDisplayed().fetchSemanticsNode().boundsInRoot
        assertTrue("$tag must be on-screen and fully hittable: $bounds in $whole",
            bounds.width > 0 && bounds.height > 0 && bounds.left >= whole.left-1 && bounds.top >= whole.top-1 &&
                bounds.right <= whole.right+1 && bounds.bottom <= whole.bottom+1)
    }

    @Test fun controlsLockAndExitInPortraitAndLandscape() {
        launch().use { s ->
            for (landscape in listOf(false,true)) {
                startDemo(s); pause(s); rotate(s,landscape)
                ui.revealPlayer()
                s.onActivity {
                    // The media deck occupies the window, not just a short region below the old app nav.
                    val decor=it.window.decorView
                    assertTrue("video does not fill window horizontally",it.deck.width >= decor.width*.98f)
                    assertTrue("video does not fill window vertically",it.deck.height >= decor.height*.98f)
                    assertFalse(it.home.isShown)
                }
                listOf("back","play_pause","timeline","more").forEach { assertControlInside("kadr_player_$it") }
                shot(if (landscape) "landscape" else "portrait")
                physical("more"); ui.await(hasTestTag("kadr_player_lock")); physical("lock")
                ui.await(hasTestTag("kadr_player_unlock")); assertControlInside("kadr_player_unlock")
                for (name in listOf("play_pause","timeline","tracks")) ui.node("kadr_player_$name").assertDoesNotExist()
                var at=0L; lateinit var p: Player
                s.onActivity { p=checkNotNull(it.player); at=p.currentPosition }
                ui.node(root).performTouchInput { doubleClick(Offset(width*.84f,height*.36f),100L) }
                inst.waitForIdleSync()
                s.onActivity { assertSame(p,it.player); assertFalse(p.playWhenReady); assertEquals("locked gestures ignored",at,p.currentPosition) }
                physical("unlock"); ui.await(hasTestTag("kadr_player_back")); assertControlInside("kadr_player_back")
                // Back dismisses a sheet without closing the item, then the visible Back exits.
                physical("speed"); ui.await(hasTestTag("kadr_player_menu")); back()
                ui.await(hasTestTag("kadr_player_play_pause")); ui.node("kadr_player_menu").assertDoesNotExist()
                s.onActivity { assertSame(p,it.player); assertFalse(p.isPlaying) }
                physical("back"); s.awaitStatus("visible Back returned to the library") { it.player == null && !it.deck.isShown && it.home.isShown }
                ui.node("screen_library").assertIsDisplayed()
            }
        }
    }

    @Test fun doubleTapTimelineAndVisibility() {
        launch().use { s ->
            startDemo(s); pause(s); rotate(s,false)
            lateinit var p: Player; var duration=0L
            s.onActivity { p=checkNotNull(it.player); duration=p.duration }
            ui.playerSeek(5_000,duration)
            fun at(time:Long) = s.awaitStatus("same paused decoder at $time ms") {
                it.player === p && !p.playWhenReady && abs(p.currentPosition-time) <= 450
            }
            at(5_000)
            fun twice(fraction: Float) = ui.node(root).performTouchInput { doubleClick(Offset(width*fraction,height*.37f),100L) }
            twice(.84f); at(15_000); twice(.16f); at(5_000)
            val seeks=mutableListOf<Long>()
            val listener=object: Player.Listener {
                override fun onPositionDiscontinuity(oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int) {
                    if (reason==Player.DISCONTINUITY_REASON_SEEK) seeks.add(newPosition.positionMs)
                }
            }
            s.onActivity { p.addListener(listener) }
            try {
                ui.node("kadr_player_timeline").assertIsDisplayed().performTouchInput {
                    swipe(Offset(width*.21f,height*.50f),Offset(width*.70f,height*.50f),480L)
                }
                s.awaitStatus("one committed scrub, not a seek for every movement or a screen gesture") {
                    val f=p.currentPosition.toDouble()/duration
                    it.player===p && !p.playWhenReady && f in 0.64..0.76 && seeks.size==1
                }
            } finally { s.onActivity { p.removeListener(listener) } }
            val audio=checkNotNull(app.getSystemService(AudioManager::class.java))
            val stream=AudioManager.STREAM_MUSIC
            val minIndex=if(android.os.Build.VERSION.SDK_INT>=28) audio.getStreamMinVolume(stream) else 0
            val maxIndex=audio.getStreamMaxVolume(stream)
            // This gate belongs on an isolated test AVD; never change a person's physical-device media level.
            assumeTrue("system-index gesture requires a disposable emulator; physical volume untouched",
                android.os.Build.HARDWARE in setOf("ranchu","goldfish"))
            assumeTrue("fixed-volume or single-index output: adjustable route not exercised",
                !audio.isVolumeFixed && maxIndex-minIndex>=2)
            val systemBefore=audio.getStreamVolume(stream)
            var gainBefore=0f; var initialBrightness=0f
            s.onActivity { gainBefore=p.volume; initialBrightness=it.window.attributes.screenBrightness }
            fun vertical(x:Float,from:Float,to:Float) = ui.node(root).performTouchInput {
                swipe(Offset(width*x,height*from),Offset(width*x,height*to),440)
            }
            val baseline=minIndex+(maxIndex-minIndex)/2
            try {
                audio.setStreamVolume(stream,baseline,0)
                wait("disposable route accepted the known mid-range media level") { audio.getStreamVolume(stream)==baseline }
                // With the movie paused and the sheet already open, an external stream change
                // must update its slider from Media3's device-volume event, not a playback tick.
                ui.revealPlayer(); physical("more")
                ui.await(hasTestTag("kadr_player_volume"))
                val mediaSlider=ui.node("kadr_player_volume")
                fun sliderAt(index:Int):Boolean {
                    val value=mediaSlider.fetchSemanticsNode().config.getOrNull(SemanticsProperties.ProgressBarRangeInfo)?.current
                    return value!=null && abs(value-(index-minIndex).toFloat()/(maxIndex-minIndex))<.015f
                }
                wait("open sheet shows actual baseline media index") { sliderAt(baseline) }
                audio.setStreamVolume(stream,baseline+1,0)
                wait("paused open sheet observes external stream change") { audio.getStreamVolume(stream)==baseline+1 && sliderAt(baseline+1) }
                audio.setStreamVolume(stream,baseline,0)
                wait("open sheet observes restored mid-range index") { audio.getStreamVolume(stream)==baseline && sliderAt(baseline) }
                closeSheet(); ui.revealPlayer()
                vertical(.86f,.44f,.68f)
                s.awaitStatus("right swipe reduces Android media stream by at least one physical index; engine gain unchanged") {
                    it.player===p && audio.getStreamVolume(stream) in minIndex until baseline && p.volume==gainBefore
                }
            } finally {
                audio.setStreamVolume(stream,systemBefore,0)
                wait("original emulator media level restored") { audio.getStreamVolume(stream)==systemBefore }
            }
            vertical(.14f,.66f,.40f)
            s.awaitStatus("left swipe applies local window brightness") {
                val brightness=it.window.attributes.screenBrightness
                brightness in 0f..1f && brightness != initialBrightness
            }
            ui.playerSeek(2_500,duration); at(2_500)
            // Negative assertion covers a full real and Compose timer window while paused.
            compose.mainClock.advanceTimeBy(5_500); SystemClock.sleep(4_800)
            ui.node("kadr_player_back").assertIsDisplayed()
            ui.playerClick("play_pause")
            s.awaitStatus("playing before chrome deadline") { p.isPlaying }
            compose.mainClock.advanceTimeBy(5_500)
            wait("playing video never auto-hid chrome",9_000) { !ui.has("kadr_player_back") }
            s.onActivity { assertSame(p,it.player); assertTrue(p.isPlaying) }
            ui.node(root).performTouchInput { click(Offset(width*.21f,height*.37f)) }
            ui.await(hasTestTag("kadr_player_back")); ui.node("kadr_player_play_pause").assertIsDisplayed()
            s.onActivity { assertTrue("single tap only reveals chrome",p.isPlaying) }
            physical("back")
        }
    }

    private fun option(prefix: String, vararg labels:String): SemanticsNodeInteraction {
        val tagged=SemanticsMatcher("actual $prefix row") {
            it.config.getOrNull(SemanticsProperties.TestTag)?.startsWith("kadr_player_${prefix}_") == true
        }
        val text=labels.map { hasText(it,substring=true,ignoreCase=true) or hasContentDescription(it,substring=true,ignoreCase=true) }
            .reduce { a,b -> a or b }
        val match=tagged and (text or hasAnyDescendant(text))
        ui.await(match)
        return compose.onNode(match).also {
            if (!it.isDisplayed()) it.performScrollTo()
            it.assertIsDisplayed().assertIsEnabled()
        }
    }
    private fun selectedLanguage(p: Player, type: Int): Set<String> = buildSet {
        for (group in p.currentTracks.groups) if (group.type==type)
            for (i in 0 until group.length) if (group.isTrackSelected(i)) add(group.getTrackFormat(i).language.orEmpty())
    }
    private fun isEnglish(language:String?)=language in setOf("en","eng")
    private fun isRussian(language:String?)=language in setOf("ru","rus")
    private fun visibleCaption(v:View, text:String):Boolean {
        if (!v.isShown || v.alpha<=0f || v.width==0 || v.height==0) return false
        // Media3's default SubtitleView paints glyphs onto its child Canvas (no TextView).
        // Render the actual isolated subtitle layer at reduced size; no controls or movie pixels
        // can satisfy this check. The paired native Cue assertion proves which cue is painted.
        if (v.javaClass.name == "androidx.media3.ui.SubtitleView") {
            val scale=minOf(1f, 450f/maxOf(v.width,v.height))
            val bitmap=Bitmap.createBitmap(maxOf(1,(v.width*scale).toInt()),maxOf(1,(v.height*scale).toInt()),Bitmap.Config.ARGB_8888)
            try {
                val canvas=android.graphics.Canvas(bitmap)
                canvas.scale(scale,scale); v.draw(canvas)
                val pixels=IntArray(bitmap.width*bitmap.height)
                bitmap.getPixels(pixels,0,bitmap.width,0,0,bitmap.width,bitmap.height)
                return pixels.count { android.graphics.Color.alpha(it)>80 && android.graphics.Color.red(it)>145 &&
                    android.graphics.Color.green(it)>145 && android.graphics.Color.blue(it)>145 }>=5
            } finally { bitmap.recycle() }
        }
        if (v is android.widget.TextView && v.text.contains(text)) return true
        if (v is android.view.ViewGroup) for (i in 0 until v.childCount) if (visibleCaption(v.getChildAt(i),text)) return true
        return false
    }
    @Test @SdkSuppress(minSdkVersion=29) // real MediaStore.Downloads + Android Files
    fun offlineTracksSpeedAndRealCue() {
        DurableSafChecks(compose).withTrackDocument { s,doc ->
            lateinit var p:ExoPlayer; lateinit var item:MediaItem; var duration=0L
            s.onActivity { p=checkNotNull(it.player); item=checkNotNull(p.currentMediaItem); duration=p.duration }
            fun sameOwner() = s.onActivity {
                assertSame("no decoder rebuild",p,it.player); assertSame("no media replacement",item,p.currentMediaItem)
                assertEquals(doc,p.currentMediaItem?.localConfiguration?.uri)
            }
            ui.playerSeek(12_000,duration)
            s.awaitStatus("real seek into subtitle interval") { !p.playWhenReady && abs(p.currentPosition-12_000L)<350 }
            ui.playerClick("speed"); ui.click("kadr_player_speed_125")
            s.awaitStatus("actual playback parameter updated without resuming or seeking") {
                p.playbackParameters.speed==1.25f && !p.playWhenReady && abs(p.currentPosition-12_000L)<350
            }
            sameOwner()
            var initial:String?=null
            // Read the actually selected native group. Some decoders defer format activation until Play.
            s.awaitStatus("one tagged native audio track selected") {
                initial=selectedLanguage(p,C.TRACK_TYPE_AUDIO).singleOrNull()
                isEnglish(initial) || isRussian(initial)
            }
            val wantRussian=isEnglish(initial)
            fun desired(lang:String?) = if (wantRussian) isRussian(lang) else isEnglish(lang)
            ui.playerClick("tracks"); ui.await(hasTestTag("kadr_player_audio"))
            ui.node("kadr_player_quality").assertDoesNotExist()
            val audioRow=if (wantRussian) option("audio","Russian","Русский") else option("audio","English","Английский")
            val retiredAudio=checkNotNull(audioRow.fetchSemanticsNode().config[androidx.compose.ui.semantics.SemanticsActions.OnClick].action)
            audioRow.performClick()
            s.awaitStatus("native alternate audio selected without losing paused position") {
                selectedLanguage(p,C.TRACK_TYPE_AUDIO).any { desired(it) } && !p.playWhenReady && abs(p.currentPosition-12_000L)<350
            }
            sameOwner()
            // Guarantee an actual Off → On transition even if the system locale selected text by default.
            option("subtitles","Off","Выключены").performClick()
            s.awaitStatus("caption stream initially disabled") { selectedLanguage(p,C.TRACK_TYPE_TEXT).isEmpty() }
            option("subtitles","English","Английский").performClick()
            s.awaitStatus("embedded caption format selected on original item and position") {
                selectedLanguage(p,C.TRACK_TYPE_TEXT).any(::isEnglish) && !p.playWhenReady && abs(p.currentPosition-12_000L)<350
            }
            closeSheet(); sameOwner()
            ui.playerClick("play_pause")
            val cue="Kadr test: blue rectangle."
            s.awaitStatus("alternate audio decoder running; Media3 delivered cue and real subtitle view painted it") {
                p.isPlaying && desired(p.audioFormat?.language) && p.currentCues.cues.any { c->c.text?.toString()==cue } && visibleCaption(it.deck,cue)
            }
            pause(s); var paused=0L; s.onActivity { paused=p.currentPosition }; sameOwner()
            ui.playerClick("tracks"); option("subtitles","Off","Выключены").performClick()
            s.awaitStatus("turning subtitles off clears output, not just a checkmark") {
                selectedLanguage(p,C.TRACK_TYPE_TEXT).isEmpty() && p.currentCues.cues.none { c->c.text?.toString()==cue } &&
                    !visibleCaption(it.deck,cue) && !p.playWhenReady && abs(p.currentPosition-paused)<350
            }
            closeSheet(); sameOwner(); ui.playerClick("back")
            s.awaitStatus("first source fully closed") { it.player==null }
            startDemo(s); pause(s)
            // A delayed action from the closed file must not reconfigure another owner's decoder.
            s.onActivity { a ->
                val replacement=checkNotNull(a.player); val newItem=checkNotNull(replacement.currentMediaItem)
                assertNotSame(p,replacement); assertNotEquals(doc,newItem.localConfiguration?.uri)
                val parameters=replacement.trackSelectionParameters
                retiredAudio()
                assertSame(replacement,a.player); assertSame(newItem,replacement.currentMediaItem)
                assertEquals(parameters,replacement.trackSelectionParameters); assertFalse(replacement.playWhenReady)
            }
            ui.playerClick("back")
        }
    }

    @Test @SdkSuppress(minSdkVersion=29) // real system MediaSession token, shell identity only for observation
    fun pictureInPictureRoundTripKeepsOwner() {
        assumeTrue("device does not advertise system PiP; capability not exercised",
            app.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE))
        val ops=checkNotNull(app.getSystemService(AppOpsManager::class.java))
        val policy=ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_PICTURE_IN_PICTURE,Process.myUid(),app.packageName)
        assumeTrue("user/system policy denies PiP; capability not exercised",policy!=AppOpsManager.MODE_IGNORED && policy!=AppOpsManager.MODE_ERRORED)
        val automation=inst.uiAutomation
        val flags=automation.serviceInfo.flags
        fun flags(value:Int) { automation.serviceInfo=automation.serviceInfo.apply { this.flags=value } }
        val manager=checkNotNull(app.getSystemService(MediaSessionManager::class.java))
        fun controllers() = try {
            automation.adoptShellPermissionIdentity(Manifest.permission.MEDIA_CONTENT_CONTROL)
            manager.getActiveSessions(null).filter { it.packageName==app.packageName }
        } finally { automation.dropShellPermissionIdentity() }
        flags(flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS or AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS)
        try { launch().use { s ->
            startDemo(s); pause(s)
            lateinit var owner:MainActivity; lateinit var p:Player; lateinit var item:MediaItem; var at=0L
            s.onActivity { owner=it; p=checkNotNull(it.player); item=checkNotNull(p.currentMediaItem); at=p.currentPosition }
            wait("opened viewing owns exactly one platform media session") { controllers().size==1 }
            val token=controllers().single().sessionToken
            val notifications=checkNotNull(app.getSystemService(NotificationManager::class.java))
            @Suppress("DEPRECATION")
            fun noticeToken(n: Notification): android.media.session.MediaSession.Token? = n.extras.getParcelable(Notification.EXTRA_MEDIA_SESSION)
            fun transportNotices() = notifications.activeNotifications.filter { it.packageName==app.packageName &&
                it.notification.category==Notification.CATEGORY_TRANSPORT }
            // Some OEMs hide the exempt notification. Do not grant POST_NOTIFICATIONS to alter the device.
            val noticeUntil=SystemClock.elapsedRealtime()+2_000
            while(transportNotices().isEmpty() && SystemClock.elapsedRealtime()<noticeUntil) SystemClock.sleep(60)
            val published=transportNotices()
            val noticePlay=if(published.isNotEmpty()) {
                val notice=published.single().notification
                assertEquals("actual notification owns the OS session",token,noticeToken(notice))
                assertEquals(Notification.VISIBILITY_PRIVATE,notice.visibility)
                val action=notice.actions.single { it.title.toString() in setOf("Play","Воспроизвести") }
                assertEquals(app.packageName,action.actionIntent.creatorPackage)
                action.actionIntent
            } else null
            val fullscreenBounds=android.graphics.Rect()
            s.onActivity { assertTrue(it.window.decorView.getGlobalVisibleRect(fullscreenBounds)) }
            ui.playerClick("pip")
            fun observed(state:(MainActivity)->Boolean):Boolean {
                var result=false; inst.runOnMainSync { result=state(owner) }; return result
            }
            wait("Android actually pinned original movie window") { observed { it.isInPictureInPictureMode && it.deck.isShown && it.player===p } }
            assertTrue(observed { !p.playWhenReady && p.currentMediaItem===item && abs(p.currentPosition-at)<400 })
            assertEquals(token,controllers().single().sessionToken)
            // Android's own controls: don't call the activity directly or fake a PiP callback.
            if (noticePlay!=null) noticePlay.send() else controllers().single().transportControls.play()
            val via=if (noticePlay!=null) "posted PRIVATE MediaStyle Play action" else "system hid the notification; MediaController Play only"
            android.util.Log.i("KadrPlayerQA", "PiP external Play path: $via")
            inst.addResults(android.os.Bundle().apply { putString("kadrPipPlayPath", via) })
            wait("platform Play in PiP acts on this decoder") { observed { it.isInPictureInPictureMode && p.isPlaying && p.currentPosition>at+150 } }
            controllers().single().transportControls.pause()
            wait("platform Pause in PiP clears play intent") { observed { !p.playWhenReady && !p.isPlaying } }
            inst.runOnMainSync { at=p.currentPosition }
            // A true ACTION_EXPAND return only means WindowManager queued the request. On a
            // fresh guest the initial PiP transition may still be animating and swallow it.
            // Require a stable actual pinned window before submitting a real system action.
            var previousBounds:android.graphics.Rect?=null
            var previousWindow=-1
            var stableSince=0L
            wait("actual paused PiP window has settled before expansion") {
                val pinned=automation.windows.firstOrNull { it.isInPictureInPictureMode }
                val bounds=android.graphics.Rect().also { pinned?.getBoundsInScreen(it) }
                val now=SystemClock.elapsedRealtime()
                if (pinned==null || bounds.isEmpty || bounds.width()>=fullscreenBounds.width() ||
                    bounds.height()>=fullscreenBounds.height() || bounds!=previousBounds || pinned.id!=previousWindow) {
                    previousBounds=bounds; previousWindow=pinned?.id ?: -1; stableSince=now
                    false
                } else now-stableSince>=1_000 && observed {
                    it.isInPictureInPictureMode && it.player===p && p.currentMediaItem===item && !p.playWhenReady
                }
            }
            val until=SystemClock.elapsedRealtime()+12_000
            var requests=0; var menuOpened=false; var lastRequest=0L
            fun find(n:AccessibilityNodeInfo):AccessibilityNodeInfo? {
                val id=n.viewIdResourceName.orEmpty().substringAfterLast('/')
                val label=n.contentDescription?.toString()?.lowercase().orEmpty()
                if (n.isEnabled && (id in setOf("expand_button","pip_expand_button","pip_menu_fullscreen_button","fullscreen_button") ||
                    label in setOf("expand","full screen","fullscreen","expand to full screen","развернуть","во весь экран"))) return n
                for (i in 0 until n.childCount) find(n.getChild(i) ?: continue)?.let { return it }
                return null
            }
            while(observed { it.isInPictureInPictureMode } && SystemClock.elapsedRealtime()<until) {
                val now=SystemClock.elapsedRealtime()
                if (requests<2 && now-lastRequest>=1_500) {
                    // Never retry from the app or on a different owner, only from a real pinned
                    // accessibility window. Reacquire nodes after each asynchronous transition.
                    assertTrue(observed { it.player===p && p.currentMediaItem===item && !p.playWhenReady })
                    val windows=automation.windows
                    val pinned=windows.firstOrNull { it.isInPictureInPictureMode }?.root
                    val button=windows.asSequence().mapNotNull { it.root }.filter { v -> v.packageName?.toString() in setOf("com.android.systemui","com.google.android.systemui") }
                        .mapNotNull(::find).firstOrNull()
                    val accepted=when {
                        pinned==null -> false
                        button!=null -> button.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                        pinned.actionList.any { it.id==AccessibilityNodeInfo.ACTION_EXPAND } -> pinned.performAction(AccessibilityNodeInfo.ACTION_EXPAND)
                        !menuOpened -> { menuOpened=pinned.performAction(AccessibilityNodeInfo.ACTION_CLICK); false }
                        else -> false
                    }
                    if(accepted) { requests++; lastRequest=now }
                }
                SystemClock.sleep(150)
            }
            assertTrue("unable to submit a real system PiP full-screen action",requests>0)
            assertTrue("system PiP window remained pinned after bounded expansion requests",observed { !it.isInPictureInPictureMode })
            wait("system restored original fullscreen Activity without autoplay") { observed { !it.isInPictureInPictureMode && it.player===p && p.currentMediaItem===item && !p.playWhenReady && abs(p.currentPosition-at)<500 } }
            assertEquals(token,controllers().single().sessionToken)
            ui.playerClick("back")
            s.awaitStatus("closing the viewing releases the decoder") { it.player==null && !it.deck.isShown }
            wait("retired platform session and its notification are gone") {
                controllers().none { it.sessionToken==token } && transportNotices().none { noticeToken(it.notification)==token }
            }
        } } finally { flags(flags) }
    }
}
