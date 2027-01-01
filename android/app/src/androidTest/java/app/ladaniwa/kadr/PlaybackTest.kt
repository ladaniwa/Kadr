package app.ladaniwa.kadr

import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.lifecycle.Lifecycle
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.atomic.AtomicBoolean
import android.app.Activity
import android.app.Application
import android.app.Instrumentation
import android.content.ContentValues
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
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
                if(!a.restart.isShown && a.web.url=="https://appassets.androidplatform.net/assets/Panel.html")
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
                assertFalse(label,a.restart.isShown)
                assertNull(label,a.player)
                assertEquals(label,"https://appassets.androidplatform.net/assets/Panel.html",a.web.url)
                a.web.evaluateJavascript(js) { result=it; done.countDown() }
            }
            assertTrue("$label callback",done.await(2,java.util.concurrent.TimeUnit.SECONDS))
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
            waitFor("localized restart") {
                var ready=false
                scenario.onActivity { ready=it.restart.isShown && !it.banner.text.contains("WebView") && it.player==null }
                ready
            }
            scenario.onActivity { it.restart.performClick() }
            panelReady(scenario)
        }
    }

    @Test fun cancelledAndInvalidDocumentSelectionsAreRecoverable() {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            panelReady(scenario)
            fun chooseWithResult(result:Instrumentation.ActivityResult) {
                val filter=IntentFilter(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    addDataType("video/*")
                }
                val monitor=instrumentation.addMonitor(filter,result,true)
                try {
                    scenario.onActivity {
                        assertTrue("native picker available",it.openDocument.isEnabled)
                        it.openDocument.performClick()
                    }
                    waitFor("native picker callback and no player") {
                        var ready=false
                        scenario.onActivity { ready=it.openDocument.isEnabled && it.web.isShown && it.player==null }
                        monitor.hits==1 && ready
                    }
                } finally {
                    instrumentation.removeMonitor(monitor)
                }
            }
            chooseWithResult(Instrumentation.ActivityResult(Activity.RESULT_CANCELED,null))
            scenario.onActivity { assertFalse(it.documentNotice.isShown) }
            chooseWithResult(Instrumentation.ActivityResult(Activity.RESULT_OK,
                Intent().setData(Uri.parse("https://example.invalid/video.mp4"))))
            scenario.onActivity {
                assertTrue(it.documentNotice.isShown)
                assertNull(it.player)
                assertTrue(it.openDocument.isEnabled)
            }
            chooseWithResult(Instrumentation.ActivityResult(Activity.RESULT_OK,
                Intent().setData(Uri.parse("content://com.android.providers.media.documents/document/video%3A0"))))
            scenario.onActivity {
                assertTrue("ungranted document rejected",it.documentNotice.isShown)
                assertNull(it.player)
                assertTrue(it.openDocument.isEnabled)
            }
            panelReady(scenario)
        }
    }

    // Real SAF integration on a stock Android 10+ device/emulator. Creates
    // one uniquely named synthetic fixture in Downloads and deletes only it.
    // No Photos permission, file:// URL, hard-coded path, or test-only grant.
    @Test fun nativeSafDocumentPlayback() {
        if(Build.VERSION.SDK_INT<29) {
            assumeTrue("Downloads collection requires Android 10",false)
            return
        }
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val app=instrumentation.targetContext
        val resolver=app.contentResolver
        val grantsBefore=resolver.persistedUriPermissions.size
        val name="Kadr-SAF-"+SystemClock.elapsedRealtime()+".mp4"
        val values=ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME,name)
            put(MediaStore.MediaColumns.MIME_TYPE,"video/mp4")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS)
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }
        val uri=checkNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,values))
        try {
            app.resources.openRawResource(R.raw.dusk).use { source ->
                checkNotNull(resolver.openOutputStream(uri)).use { dest -> source.copyTo(dest) }
            }
            resolver.update(uri,ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING,0) },null,null)
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                panelReady(scenario)
                val automation=instrumentation.uiAutomation
                fun click(node:AccessibilityNodeInfo):Boolean {
                    var current:AccessibilityNodeInfo?=node
                    while(current!=null) {
                        if(current.isClickable && current.isEnabled)
                            return current.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                        current=current.parent
                    }
                    return false
                }
                fun find(root:AccessibilityNodeInfo, wanted:(AccessibilityNodeInfo)->Boolean):AccessibilityNodeInfo? {
                    if(wanted(root)) return root
                    for(i in 0 until root.childCount) {
                        val child=root.getChild(i) ?: continue
                        find(child,wanted)?.let { return it }
                    }
                    return null
                }
                fun selectFixture() {
                    scenario.onActivity {
                        assertTrue("picker can be reopened",it.openDocument.isEnabled)
                        it.openDocument.performClick()
                    }
                    var openedNavigation=false
                    var selectedDownloads=false
                    waitFor("select the synthetic video from the system document picker") {
                        val root=automation.rootInActiveWindow ?: return@waitFor false
                        if(root.packageName?.toString()==app.packageName) return@waitFor false
                        val file=root.findAccessibilityNodeInfosByText(name)
                            .firstOrNull { it.text?.toString()==name }
                        if(file!=null && click(file)) return@waitFor true
                        if(!selectedDownloads) {
                            val downloads=root.findAccessibilityNodeInfosByText("Downloads")
                                .plus(root.findAccessibilityNodeInfosByText("Загрузки"))
                                .firstOrNull { n ->
                                    val text=n.text?.toString()
                                    (text=="Downloads" || text=="Загрузки") && n.isVisibleToUser
                                }
                            if(downloads!=null && click(downloads)) selectedDownloads=true
                            else if(!openedNavigation) {
                                val navigation=find(root) { n ->
                                    n.contentDescription?.toString() in setOf("Show roots","Open navigation drawer",
                                        "Показать корневые каталоги","Открыть меню навигации")
                                }
                                if(navigation!=null && click(navigation)) openedNavigation=true
                            }
                        }
                        false
                    }
                }
                selectFixture()
                fun await(description:String,condition:(MainActivity)->Boolean) {
                    waitFor(description) {
                        var matches=false
                        scenario.onActivity { matches=condition(it) }
                        matches
                    }
                }
                await("document reaches native Media3 paused with duration") {
                    it.rendered && it.player?.let { p -> !p.playWhenReady && p.duration in 23000L..25000L }==true
                }
                // The native-only source is never represented in the panel.
                val state=AtomicBoolean()
                scenario.onActivity {
                    assertFalse(it.web.isShown)
                    assertFalse(it.deck.keepScreenOn)
                    it.web.evaluateJavascript("JSON.stringify([location.href,document.body.textContent])") { result ->
                        state.set(result?.let { text ->
                            text.contains("https://appassets.androidplatform.net/assets/Panel.html") &&
                                !text.contains(name) && !text.contains("content://")
                        }==true)
                    }
                }
                waitFor("trusted panel remains uninformed") { state.get() }
                scenario.onActivity { it.toggle.performClick() }
                await("native SAF playback begins") { it.player?.isPlaying==true }
                scenario.onActivity { it.toggle.performClick(); it.forward.performClick() }
                await("paused seek") { it.player?.let { p -> !p.playWhenReady && p.currentPosition>=9500 }==true }
                val saved=longArrayOf(0L)
                scenario.onActivity { saved[0]=checkNotNull(it.player).currentPosition }
                scenario.recreate()
                await("recreated native document at paused position") {
                    it.rendered && it.player?.let { p -> !p.playWhenReady && abs(p.currentPosition-saved[0])<=1000 }==true
                }
                scenario.moveToState(Lifecycle.State.CREATED)
                scenario.onActivity { assertNull(it.player); assertFalse(it.deck.keepScreenOn) }
                scenario.moveToState(Lifecycle.State.RESUMED)
                await("native document resumes on Home return paused") {
                    it.rendered && it.player?.let { p -> !p.playWhenReady && abs(p.currentPosition-saved[0])<=1000 }==true
                }
                scenario.onActivity { it.closeButton.performClick() }
                await("document closed, picker available") { it.player==null && it.openDocument.isEnabled && it.web.isShown }
                selectFixture()
                await("second explicit selection starts paused from zero") {
                    it.rendered && it.player?.let { p -> !p.playWhenReady && p.currentPosition<1000 }==true
                }
                scenario.onActivity { it.closeButton.performClick() }
                await("repeated selection closed") { it.player==null && it.openDocument.isEnabled }
                assertEquals("no persistent URI permission taken",grantsBefore,resolver.persistedUriPermissions.size)
                panelReady(scenario)
            }
        } finally {
            resolver.delete(uri,null,null)
        }
    }

    @Test fun transientAudioFocusLossRequiresExplicitPlay() {
        // Request real platform focus from a different listener without
        // backgrounding the Activity. Lifecycle pausing must not mask this case.
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            panelReady(scenario)
            val clicked=AtomicBoolean()
            waitFor("open bundled playback") {
                if(!clicked.get()) scenario.onActivity { a ->
                    a.web.evaluateJavascript("""(()=>{const b=document.getElementById('play');
                      if(!b||b.disabled||channel.state().stage!=='active')return false;
                      b.click();return true})()""") { value -> if(value=="true") clicked.set(true) }
                }
                clicked.get()
            }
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
                val clicked=AtomicBoolean()
                waitFor("no active handshake") {
                    if(!clicked.get()) scenario.onActivity {
                        it.web.evaluateJavascript("""(()=>{const b=document.getElementById('play');
                          if(!b||b.disabled||channel.state().stage!=='active')return false;
                          b.click();return true})()""") { value -> if(value=="true") clicked.set(true) }
                    }
                    clicked.get()
                }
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
