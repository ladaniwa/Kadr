package app.ladaniwa.kadr

import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.lifecycle.Lifecycle
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.atomic.AtomicBoolean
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

    @Test fun deniedNavigationAndFrame() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            panelReady(scenario)
            val attempted=AtomicBoolean()
            scenario.onActivity { a ->
                a.web.evaluateJavascript("""(()=>{
                    const frame=document.createElement('iframe');
                    frame.srcdoc='<p id="nested">blocked</p>';
                    document.body.appendChild(frame);
                    location.href='https://example.invalid/';
                    return true;
                })()""") { attempted.set(it=="true") }
            }
            waitFor("navigation attempted") { attempted.get() }
            val checked=AtomicBoolean()
            scenario.onActivity { a ->
                a.web.evaluateJavascript("""(()=>{
                    const frame=document.querySelector('iframe');
                    return !!frame && !frame.contentDocument?.getElementById('nested')
                        && location.href==='https://appassets.androidplatform.net/assets/Panel.html'
                        && channel.state().stage==='active';
                })()""") { checked.set(it=="true") }
                assertNull(a.player)
            }
            waitFor("CSP and navigation blocked") { checked.get() }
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
                val before=position()
                var landscape=false
                scenario.onActivity {
                    landscape=it.resources.configuration.orientation!=Configuration.ORIENTATION_LANDSCAPE
                    it.requestedOrientation=if(landscape) ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
                        else ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                }
                await("rotation from running=$running preserves paused position") {
                    val rotated=(it.resources.configuration.orientation==Configuration.ORIENTATION_LANDSCAPE)==landscape
                    rotated && pausedAt(it,before)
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
