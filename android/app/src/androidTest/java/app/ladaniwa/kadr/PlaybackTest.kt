package app.ladaniwa.kadr

import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.lifecycle.Lifecycle
import org.junit.Assert.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.atomic.AtomicBoolean
import android.app.Activity
import android.app.Application
import android.app.Instrumentation
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.SystemClock
import android.os.Bundle
import android.view.accessibility.AccessibilityNodeInfo
import androidx.test.platform.app.InstrumentationRegistry
import androidx.media3.common.Player
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.junit.Assume.assumeTrue
import kotlin.math.abs
import android.content.pm.ActivityInfo
import android.content.res.Configuration

@RunWith(AndroidJUnit4::class)
class PlaybackTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val ui = HorizonUi(compose)
    private fun waitFor(description:String,condition:()->Boolean) {
        val end=SystemClock.elapsedRealtime()+30000
        while(!condition()) {
            if(SystemClock.elapsedRealtime()>end) fail(description)
            SystemClock.sleep(100)
        }
    }

    private fun panelReady(scenario:ActivityScenario<MainActivity>) {
        val ready=AtomicBoolean()
        waitFor("active trusted document") {
            scenario.onActivity { a ->
                if(a.web.url=="https://appassets.androidplatform.net/assets/Panel.html")
                    a.web.evaluateJavascript("typeof channel!=='undefined' && channel.state().stage==='active'",{
                        ready.set(it=="true")
                    })
            }
            ready.get()
        }
    }

    // Re-read the document on every poll. Never wait on a frozen JS result.
    private fun checkPage(scenario:ActivityScenario<MainActivity>, label:String, js:String, once:Boolean=false) {
        val end=SystemClock.elapsedRealtime()+5000
        do {
            val done=java.util.concurrent.CountDownLatch(1)
            var result:String?=null
            scenario.onActivity { a ->
                assertNull(label,a.player)
                assertEquals(label,"https://appassets.androidplatform.net/assets/Panel.html",a.web.url)
                a.web.evaluateJavascript(js) { result=it; done.countDown() }
            }
            assertTrue("$label callback",done.await(2,java.util.concurrent.TimeUnit.SECONDS))
            ui.node("panel_failure").assertDoesNotExist()
            if(result=="true") return
            if(once || SystemClock.elapsedRealtime()>=end) fail("$label returned $result")
            SystemClock.sleep(100)
        } while(true)
    }

    @Test fun deniedNavigationAndFrame() {
        val origin="https://appassets.androidplatform.net"
        val url="$origin/assets/Panel.html"
        assertTrue(trustedPanelMessage(true,url,origin))
        assertFalse(trustedPanelMessage(false,url,origin))
        assertFalse(trustedPanelMessage(true,url,"$origin.invalid"))
        assertFalse(trustedPanelMessage(true,"$url?child",origin))
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            panelReady(scenario)
            checkPage(scenario,"external frame attempt","""(()=>{
                window.deniedFrame=false;
                document.addEventListener('securitypolicyviolation',e=>{
                    if(e.effectiveDirective==='frame-src' && e.disposition==='enforce') window.deniedFrame=true;
                });
                const f=document.createElement('iframe');
                f.src='https://example.invalid/';
                document.body.appendChild(f);
                return true;
            })()""",true)
            checkPage(scenario,"enforced frame-src violation","window.deniedFrame===true")
            checkPage(scenario,"untrusted srcdoc assignment","""(()=>{
                const frame=document.createElement('iframe');
                frame.id='probe';
                try { frame.srcdoc='<p id="nested">blocked</p>'; }
                catch(e) { if(!(e instanceof TypeError)) throw e; }
                document.body.appendChild(frame);
                return !frame.hasAttribute('srcdoc');
            })()""",true)
            checkPage(scenario,"empty child document","""(()=>{
                const f=document.getElementById('probe');
                return !!f && !!f.contentDocument && !f.contentDocument.getElementById('nested');
            })()""")
            // This invalid envelope would put the main bridge into failure.
            // Some providers omit the listener in about:blank altogether.
            checkPage(scenario,"child bridge challenge","""(()=>{
                const child=document.getElementById('probe').contentWindow;
                if(child.KadrHost) child.KadrHost.postMessage('{}');
                return child!==window;
            })()""",true)
            checkPage(scenario,"navigation attempted","""(()=>{
                window.afterNav=false;
                setTimeout(()=>{window.afterNav=true},250);
                location.href='https://example.invalid/';
                return true;
            })()""",true)
            checkPage(scenario,"original document survived","window.afterNav===true")
            checkPage(scenario,"trusted location","location.href==='https://appassets.androidplatform.net/assets/Panel.html'")
            checkPage(scenario,"bridge still active","channel.state().stage==='active' && !document.getElementById('play').disabled")
        }
    }

    @Test fun rendererRestart() {
        assumeTrue(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_VIEW_RENDERER_TERMINATE))
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            panelReady(scenario)
            var terminated=false
            scenario.onActivity { terminated=WebViewCompat.getWebViewRenderProcess(it.web)?.terminate()==true }
            assumeTrue("separate renderer unavailable",terminated)
            ui.rendererFailure()
            scenario.onActivity { assertNull(it.player) }
            ui.click("restart_panel", scroll = true)
            panelReady(scenario)
        }
    }

    @Test fun cancelledAndInvalidDocumentSelectionsAreRecoverable() {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val resolver = instrumentation.targetContext.contentResolver
        val grantsBefore = resolver.persistedUriPermissions.map { it.uri }.toSet()
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            panelReady(scenario)
            // Run in the CI/disposable test catalog. Neither a cancellation, a web URL nor
            // a content URI lacking a picker-granted read may produce a catalog entry.
            ui.node("library_empty").assertExists()
            fun chooseWithResult(result:Instrumentation.ActivityResult) {
                val filter=IntentFilter(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    addDataType("video/*")
                }
                val monitor=instrumentation.addMonitor(filter,result,true)
                try {
                    ui.click("open_document", scroll = true)
                    waitFor("system picker launched exactly once") { monitor.hits == 1 }
                    ui.enabled("open_document")
                    scenario.onActivity { assertNull(it.player) }
                    ui.node("library_empty").assertExists()
                    assertEquals(grantsBefore, resolver.persistedUriPermissions.map { it.uri }.toSet())
                } finally {
                    instrumentation.removeMonitor(monitor)
                }
            }
            chooseWithResult(Instrumentation.ActivityResult(Activity.RESULT_CANCELED,null))
            ui.node("document_notice").assertDoesNotExist()
            chooseWithResult(Instrumentation.ActivityResult(Activity.RESULT_OK,
                Intent().setData(Uri.parse("https://example.invalid/video.mp4"))))
            ui.notice("Choose a readable video file.", "Выберите доступный видеофайл.")
            chooseWithResult(Instrumentation.ActivityResult(Activity.RESULT_OK,
                Intent().setData(Uri.parse("content://com.android.providers.media.documents/document/video%3A0"))))
            ui.notice("Choose a readable video file.", "Выберите доступный видеофайл.")
            panelReady(scenario)
        }
    }

    @Test
    @androidx.test.filters.SdkSuppress(minSdkVersion = 29) // MediaStore.Downloads
    fun nativeSafDocumentPlayback() = DurableSafChecks(compose).savedLibrary()

    @Test
    @androidx.test.filters.SdkSuppress(minSdkVersion = 29)
    fun revokedLibraryGrantNeverOpensDemo() = DurableSafChecks(compose).revokedGrant()

    @Test fun transientAudioFocusLossRequiresExplicitPlay() {
        // Request real platform focus from a different listener without
        // backgrounding the Activity. Lifecycle pausing must not mask this case.
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            panelReady(scenario)
            ui.click("play_demo", scroll = true)
            fun await(message:String,condition:(MainActivity)->Boolean) {
                waitFor(message) {
                    var ok=false
                    scenario.onActivity { ok=condition(it) }
                    ok
                }
            }
            await("playing before interruption") { it.rendered && it.player?.isPlaying==true }
            val context=InstrumentationRegistry.getInstrumentation().targetContext
            val audio=checkNotNull(context.getSystemService(android.media.AudioManager::class.java))
            val request=android.media.AudioFocusRequest.Builder(android.media.AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                .setAudioAttributes(android.media.AudioAttributes.Builder()
                    .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_MOVIE).build())
                .setOnAudioFocusChangeListener({},android.os.Handler(android.os.Looper.getMainLooper()))
                .build()
            val lost=AtomicBoolean()
            val unexpectedResume=AtomicBoolean()
            var original:Player?=null
            var granted=false
            try {
                scenario.onActivity { a ->
                    val p=checkNotNull(a.player)
                    original=p
                    p.addListener(object:Player.Listener {
                        override fun onPlaybackSuppressionReasonChanged(reason:Int) {
                            if(reason==Player.PLAYBACK_SUPPRESSION_REASON_TRANSIENT_AUDIO_FOCUS_LOSS)
                                lost.set(true)
                        }
                        override fun onIsPlayingChanged(isPlaying:Boolean) {
                            if(lost.get() && isPlaying) unexpectedResume.set(true)
                        }
                    })
                    granted=audio.requestAudioFocus(request)==android.media.AudioManager.AUDIOFOCUS_REQUEST_GRANTED
                }
                assumeTrue("platform denied test-only audio focus",granted)
                await("real transient audio-focus callback") { lost.get() }
                scenario.onActivity {
                    assertEquals(Lifecycle.State.RESUMED,it.lifecycle.currentState)
                    assertSame(original,it.player)
                    assertFalse("a transient loss must clear Media3's play intent",it.player!!.playWhenReady)
                }
            } finally {
                if(granted) audio.abandonAudioFocusRequest(request)
            }
            await("player ready and paused after focus gain") {
                it.player?.let { p -> !p.playWhenReady && !p.isPlaying &&
                    p.playbackSuppressionReason==Player.PLAYBACK_SUPPRESSION_REASON_NONE }==true &&
                    !it.deck.keepScreenOn
            }
            // Observe beyond the gain dispatch; no intermediate auto-restart
            // is allowed either, even if the player eventually paused again.
            InstrumentationRegistry.getInstrumentation().waitForIdleSync()
            assertFalse("focus gain restarted the prior viewing",unexpectedResume.get())
            scenario.onActivity { a ->
                assertSame(original,a.player)
                assertEquals(Lifecycle.State.RESUMED,a.lifecycle.currentState)
                a.toggle.performClick()
            }
            await("explicit Play still works") { it.player?.isPlaying==true }
        }
    }

    @Test fun bundledPanelToPlayer() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            fun await(message:String,condition:(MainActivity)->Boolean) {
                waitFor(message) {
                    var ok=false
                    scenario.onActivity { ok=condition(it) }
                    ok
                }
            }
            fun play() {
                ui.click("play_demo", scroll = true)
                await("Media3 first frame") { it.rendered && it.player?.isPlaying==true }
            }
            fun positionInRange(a:MainActivity)=(a.player?.currentPosition ?: 0)>=9500
            fun position():Long {
                var time=-1L
                scenario.onActivity { time=checkNotNull(it.player).currentPosition }
                return time
            }
            fun pausedAt(a:MainActivity,time:Long)=a.rendered && !a.deck.keepScreenOn &&
                a.player?.let { p -> !p.playWhenReady && abs(p.currentPosition-time)<=750 }==true
            fun rotate(running:Boolean) {
                val app=InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as Application
                var owner:MainActivity?=null
                var engine:Player?=null
                var before=-1L
                var requestedAt=0L
                var pausedPosition:Long?=null
                var validPause=false
                var landscape=false
                // All observations run on the main thread. Android may take longer than the
                // seek tolerance to deliver onPause after a requested rotation while playing.
                val observer=object:Application.ActivityLifecycleCallbacks {
                    override fun onActivityPaused(activity:Activity) {
                        if(activity!==owner || pausedPosition!=null) return
                        val p=owner?.player ?: return
                        val at=p.currentPosition
                        pausedPosition=at
                        val elapsed=if(running) SystemClock.elapsedRealtime()-requestedAt else 0L
                        validPause=p===engine && !p.playWhenReady && at-before in -750L..(elapsed+750L)
                    }
                    override fun onActivityCreated(activity:Activity,state:Bundle?) {}
                    override fun onActivityStarted(activity:Activity) {}
                    override fun onActivityResumed(activity:Activity) {}
                    override fun onActivityStopped(activity:Activity) {}
                    override fun onActivitySaveInstanceState(activity:Activity,state:Bundle) {}
                    override fun onActivityDestroyed(activity:Activity) {}
                }
                app.registerActivityLifecycleCallbacks(observer)
                try {
                    scenario.onActivity {
                        owner=it
                        val p=checkNotNull(it.player)
                        engine=p
                        assertEquals("rotation input playing",running,p.isPlaying)
                        before=p.currentPosition
                        landscape=it.resources.configuration.orientation!=Configuration.ORIENTATION_LANDSCAPE
                        requestedAt=SystemClock.elapsedRealtime()
                        it.requestedOrientation=if(landscape) ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
                            else ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                    }
                    await("rotation from running=$running restores the original player's paused position") { current ->
                        val at=pausedPosition
                        val rotated=(current.resources.configuration.orientation==Configuration.ORIENTATION_LANDSCAPE)==landscape
                        current!==owner && rotated && validPause && at!=null && pausedAt(current,at)
                    }
                } finally {
                    app.unregisterActivityLifecycleCallbacks(observer)
                }
            }
            fun seekTo(ms:Int) {
                scenario.onActivity {
                    val arg=Bundle().apply {
                        putFloat(AccessibilityNodeInfo.ACTION_ARGUMENT_PROGRESS_VALUE,ms.toFloat())
                    }
                    assertTrue(it.timeline.performAccessibilityAction(
                        AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_PROGRESS.id,arg))
                }
            }
            play()
            await("foreground playback") { it.deck.keepScreenOn }
            scenario.onActivity { it.toggle.performClick() }
            val before=position()
            scenario.onActivity { it.forward.performClick() }
            await("paused seek") { pausedAt(it,before+10000) && positionInRange(it) }
            rotate(false)
            val saved=position()
            scenario.recreate()
            await("recreated paused at previous position") { pausedAt(it,saved) && positionInRange(it) }
            scenario.onActivity { it.toggle.performClick() }
            await("resumed") { it.player?.isPlaying==true }
            rotate(true)
            seekTo(6000)
            await("accessible seekbar") { pausedAt(it,6000) }
            scenario.onActivity { it.toggle.performClick() }
            await("playing before background") { it.player?.isPlaying==true }
            val background=position()
            scenario.moveToState(Lifecycle.State.CREATED)
            scenario.onActivity { assertNull(it.player); assertFalse(it.deck.keepScreenOn) }
            scenario.moveToState(Lifecycle.State.RESUMED)
            await("background must pause") { pausedAt(it,background) }
            seekTo(23000)
            await("near end") { pausedAt(it,23000) }
            scenario.onActivity { it.toggle.performClick() }
            await("end releases display") { it.player?.playbackState==Player.STATE_ENDED && !it.deck.keepScreenOn }
            scenario.onActivity { it.toggle.performClick() }
            await("replay") { it.player?.let { p -> p.isPlaying && p.currentPosition<3000 }==true }
            scenario.onActivity { it.closeButton.performClick() }
            await("released") { it.player==null && !it.deck.keepScreenOn }
            play()
            InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
            await("back released") { it.player==null }
        }
    }
}
