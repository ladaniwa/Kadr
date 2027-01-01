package app.ladaniwa.kadr

import android.content.Context
import android.net.ConnectivityManager
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.EditText
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.test.core.app.ActivityScenario
import androidx.test.espresso.Espresso.onView
import androidx.test.espresso.NoMatchingRootException
import androidx.test.espresso.NoMatchingViewException
import androidx.test.espresso.action.ViewActions.click
import androidx.test.espresso.matcher.ViewMatchers.*
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.hamcrest.Matchers.equalTo
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

private const val PANEL="https://appassets.androidplatform.net/assets/Panel.html"
private const val FIXTURE="https://raw.githubusercontent.com/ladaniwa/Kadr/9f9e2af5350a70fc5c227c0bf64368694634ad31/tests"
private const val PAGE="https://raw.githubusercontent.com/ladaniwa/Kadr/watch-fixture"

/** Maintainer-owned geometry/silence only; production networking is opt-in. No external websites, account or credentials. */
@RunWith(AndroidJUnit4::class)
class RemoteHandoffRegressionTest {
    @get:Rule val compose=createEmptyComposeRule()
    private val ui=HorizonUi(compose)
    private val app get()=InstrumentationRegistry.getInstrumentation().targetContext
    private fun launch()=ActivityScenario.launch<MainActivity>(checkNotNull(app.packageManager.getLaunchIntentForPackage(app.packageName)))
    private fun clickTag(tag:String)=onView(withTagValue(equalTo<Any>(tag))).perform(click())
    private fun positive()=onView(withId(android.R.id.button1))
    private fun awaitValue(message:String,fn:()->Boolean) {
        val end=SystemClock.elapsedRealtime()+18_000
        while(!fn()) { assertTrue(message,SystemClock.elapsedRealtime()<end); SystemClock.sleep(75) }
    }
    private fun js(s:ActivityScenario<MainActivity>,get:(MainActivity)->WebView,expression:String):String? {
        val done=CountDownLatch(1); var out:String?=null
        s.onActivity { get(it).evaluateJavascript(expression) { v -> out=v; done.countDown() } }
        // Android may retire an evaluateJavascript request made against the previous document while
        // switching renderers. A missing callback is never a pass: re-query the live document inside
        // the caller's bounded predicate and require the expected value.
        return if(done.await(1200,TimeUnit.MILLISECONDS)) out else null
    }
    private fun initialPanel(s:ActivityScenario<MainActivity>) {
        awaitValue("real packaged panel active") { js(s,{it.web},"location.href==='$PANEL' && typeof KadrHost!=='undefined' && typeof channel!=='undefined' && channel.state().stage==='active'")=="true" }
    }
    /** Observe only the isolated test view's child addition. It occurs BEFORE production dispatches loadUrl.
     * The test disables external transport and supplies HTML, but never replaces either production WebViewClient. */
    private fun denyFixtureBrowserTransport(root:ViewGroup) {
        fun added(child:View) { if(child is WebView && child.tag=="remote-web") child.settings.blockNetworkLoads=true
            else if(child is ViewGroup) denyFixtureBrowserTransport(child) }
        for(i in 0 until root.childCount) added(root.getChildAt(i))
        root.setOnHierarchyChangeListener(object:ViewGroup.OnHierarchyChangeListener {
            override fun onChildViewAdded(parent:View,child:View)=added(child)
            override fun onChildViewRemoved(parent:View,child:View) {}
        })
    }
    private fun fixtureView(s:ActivityScenario<MainActivity>,browser:KadrRemoteBrowser):WebView {
        var view:WebView?=null
        s.awaitStatus("production browser created a remote WebView after explicit entry") {
            view=browser.findViewWithTag<WebView>("remote-web"); view!=null
        }
        return checkNotNull(view).also { v ->
            s.onActivity { assertTrue(v.settings.blockNetworkLoads) }
            // Do not issue stopLoading followed immediately by loadData: Chromium can commit the
            // cancelled navigation after the new renderer starts.
            s.awaitStatus("initial network-blocked fixture navigation retired") { v.progress==100 }
        }
    }
    private fun checkSource(s:ActivityScenario<MainActivity>,browser:KadrRemoteBrowser) {
        // Reaching readyState does not guarantee that Android delivered onPageCommitVisible to the native chooser yet.
        s.awaitStatus("current document committed to the native chooser") { browser.findViewWithTag<View>("remote-check")?.isEnabled==true }
        clickTag("remote-check")
    }
    private fun doc(s:ActivityScenario<MainActivity>,remote:WebView,page:String,title:String,src:String?) {
        val media=if(src==null) "" else "<video preload='none' width='320' height='180' controls src='$src'></video>"
        s.onActivity { remote.loadDataWithBaseURL(page,"<!doctype html><title>$title</title><p>$title</p>$media","text/html","UTF-8",page) }
        var lastUrl:String?=null; var lastTitle:String?=null; var lastProgress=0
        val end=SystemClock.elapsedRealtime()+20_000
        while(true) {
            s.onActivity { lastUrl=remote.url; lastTitle=remote.title; lastProgress=remote.progress }
            if(lastUrl==page && lastTitle==title && lastProgress==100) break
            assertTrue("Expected synthetic document $title, got title=$lastTitle url=$lastUrl progress=$lastProgress",SystemClock.elapsedRealtime()<end)
            SystemClock.sleep(75)
        }
        awaitValue("fixture document committed, not a previous navigation") { js(s,{remote},"document.title==='$title' && document.readyState==='complete' && location.href==='$page'")=="true" }
    }

    @Test fun separateRealWebViewsAndSingleNativeConfirmationForCurrentDocumentOnly() {
        launch().use { s ->
            initialPanel(s)
            lateinit var browser:KadrRemoteBrowser; lateinit var web:WebView
            val accepted=mutableListOf<Pair<String,String>>()
            s.onActivity { a ->
                browser=KadrRemoteBrowser(a,false,{true},{page,media -> accepted.add(page to media)},{})
                a.addContentView(browser,ViewGroup.LayoutParams(-1,-1)); denyFixtureBrowserTransport(browser)
                browser.open(PAGE)
            }
            try {
                web=fixtureView(s,browser); s.onActivity { assertNotSame(it.web,web) }
                val m="$FIXTURE/titled-tracks.mp4"
                doc(s,web,PAGE,"first",m)
                assertEquals("no native panel channel on an ordinary page","true",js(s,{web},"typeof KadrHost==='undefined' && typeof channel==='undefined'"))
                s.onActivity { assertTrue(accepted.isEmpty()); assertNull(it.player) }
                awaitValue("current HTML5 media and native source action are ready") { js(s,{web},"document.querySelector('video').currentSrc==='$m'")=="true" }; checkSource(s,browser)
                positive().check(androidx.test.espresso.assertion.ViewAssertions.matches(isDisplayed()))
                // The document changes while the native confirmation is still on screen. Retiring the old choice is mandatory.
                doc(s,web,"$PAGE-new","second",null)
                try { positive().perform(click()) } catch(_:NoMatchingViewException) { } catch(_:NoMatchingRootException) { }
                s.onActivity { assertTrue("retired source was not accepted",accepted.isEmpty()) }
                doc(s,web,PAGE,"third",m); awaitValue("new document has selected its own media") { js(s,{web},"document.querySelector('video').currentSrc==='$m'")=="true" }; checkSource(s,browser)
                s.onActivity { assertTrue("finding a source is not consent",accepted.isEmpty()) }
                positive().perform(click()); s.onActivity { assertEquals(listOf(PAGE to m),accepted); assertNull(it.player) }
                initialPanel(s)
            } finally { s.onActivity { (browser.parent as? ViewGroup)?.removeView(browser); browser.dispose() } }
        }
    }

    @Test fun invalidDirectInputNeverReachesSourceOwnerOrPrivilegedPanel() {
        launch().use { s ->
            initialPanel(s)
            lateinit var browser:KadrRemoteBrowser; val accepted=mutableListOf<String>()
            s.onActivity { a ->
                browser=KadrRemoteBrowser(a,false,{true},{_,m -> accepted.add(m)},{})
                a.addContentView(browser,ViewGroup.LayoutParams(-1,-1))
                assertNull("empty entry must not allocate or navigate a remote page",browser.findViewWithTag<WebView>("remote-web"))
            }
            try {
                for(input in listOf("not a web URL","file:///private/movie.mp4","http://example.org/sample.mp4")) {
                    s.onActivity { browser.findViewWithTag<EditText>("remote-address").setText(input) }; clickTag("remote-go")
                    s.onActivity { assertTrue(accepted.isEmpty()); assertNull(it.player); assertEquals(PANEL,it.web.url); assertNull(browser.findViewWithTag<WebView>("remote-web")) }
                    positive().check(androidx.test.espresso.assertion.ViewAssertions.doesNotExist())
                }
            } finally { s.onActivity { (browser.parent as? ViewGroup)?.removeView(browser); browser.dispose() } }
            initialPanel(s)
        }
    }

    @Test fun meteredNetworkDeclineIsNotPermissionToBrowseOrPlay() {
        assumeTrue("matrix-only: configure test AVD as metered first",InstrumentationRegistry.getArguments().getString("expectMetered")=="true")
        val cm=app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        assertNotNull("test AVD has connectivity",cm.activeNetwork); assertTrue("fixture is really metered",cm.isActiveNetworkMetered)
        launch().use { s ->
            initialPanel(s); ui.select("sources"); ui.click("open_browser",true)
            positive().check(androidx.test.espresso.assertion.ViewAssertions.matches(isDisplayed()))
            onView(withId(android.R.id.button2)).perform(click())
            s.awaitStatus("decline must leave no active source or remote WebView") {
                it.player==null && it.window.decorView.findViewWithTag<View>("remote-address")==null && it.window.decorView.findViewWithTag<View>("remote-web")==null
            }
            initialPanel(s)
        }
    }

    // Optional, genuinely uses the app's DNS/TLS, network gate, same-host HLS resources, Media3 decoder and Surface.
    // Unlike the hermetic tests above, a failed network/setup is a FAILURE when explicitly requested, never a fake pass.
    private fun publishedFixture(hls:Boolean) {
        assumeTrue("public synthetic fixture gate is opt-in",InstrumentationRegistry.getArguments().getString("publicKadrFixture")=="true")
        val cm=app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        assertNotNull("test AVD has active connectivity",cm.activeNetwork)
        assertFalse("use unmetered AVD Wi-Fi; never grant actual cellular usage silently",cm.isActiveNetworkMetered)
        launch().use { s ->
            initialPanel(s); ui.select("sources"); ui.click("open_browser",true)
            val url=if(hls) "$FIXTURE/hls/master.m3u8" else "$FIXTURE/titled-tracks.mp4"
            if(hls) {
                // Model our own ordinary HTML5 site's document body. Browser extraction/confirmation and all subsequent
                // Media3 HTTPS requests are production. This is NOT a real third-party website or site login test.
                lateinit var browser:KadrRemoteBrowser
                s.onActivity { a ->
                    val entry=checkNotNull(a.window.decorView.findViewWithTag<EditText>("remote-address"))
                    var v:View?=entry; while(v!=null && v !is KadrRemoteBrowser) v=v.parent as? View
                    browser=checkNotNull(v as? KadrRemoteBrowser); denyFixtureBrowserTransport(browser); browser.open(PAGE)
                }
                val live=fixtureView(s,browser)
                doc(s,live,PAGE,"Kadr QA HLS",url)
                awaitValue("WebView selected HLS URL") { js(s,{live},"document.querySelector('video').currentSrc==='$url'")=="true" }
                checkSource(s,browser)
            } else {
                s.onActivity { checkNotNull(it.window.decorView.findViewWithTag<EditText>("remote-address")).setText(url) }; clickTag("remote-go")
            }
            positive().check(androidx.test.espresso.assertion.ViewAssertions.matches(isDisplayed()))
            s.onActivity { assertNull("typing the direct link cannot start playback",it.player) }; positive().perform(click())
            s.awaitStatus("HTTPS ${if(hls) "master + variant + TS" else "MP4"} rendered and advanced") {
                val p=it.player; p!=null && it.rendered && p.isPlaying && p.currentPosition>150 && p.videoSize.width>0
            }
            ui.playerClick("play_pause"); s.awaitStatus("explicit remote pause preserved") { it.player?.playWhenReady==false }
            s.onActivity { a ->
                val p=checkNotNull(a.player); assertEquals(Player.STATE_READY,p.playbackState)
                val heights=p.currentTracks.groups.filter { it.type==C.TRACK_TYPE_VIDEO }.flatMap { g -> (0 until g.length).map { g.getTrackFormat(it).height } }.filter { it>0 }.toSet()
                if(hls) assertTrue("real native HLS ladder $heights",heights.containsAll(setOf(108,360,720))) else assertEquals(setOf(96),heights)
            }
            ui.revealPlayer()
            if(hls) ui.node("kadr_player_quality_button").assertIsDisplayed().assertIsEnabled()
            else ui.node("kadr_player_quality_button").assertDoesNotExist()
            ui.playerClick("back"); s.awaitStatus("remote decoder released on exit") { it.player==null && !it.deck.isShown }
            // Leaving the decoder can return to the remote page. Dismiss it before reading native diagnostics.
            var browserOpen=false; s.onActivity { browserOpen=it.window.decorView.findViewWithTag<View>("remote-close")?.isShown==true }
            if(browserOpen) clickTag("remote-close")
            ui.select("traffic")
            val card=hasAnyAncestor(hasTestTag("online_playback_stats")); val bytes=hasText("Received by the player") or hasText("Принято плеером")
            compose.onNode(card and bytes).performScrollTo().assertIsDisplayed()
            compose.onNode(card and (hasText("No data") or hasText("Нет данных"))).assertDoesNotExist()
        }
    }
    @Test fun publishedHttpsHlsDecodesAfterNativeConfirmation()=publishedFixture(true)
    @Test fun publishedHttpsMp4DecodesAfterNativeConfirmation()=publishedFixture(false)
}
