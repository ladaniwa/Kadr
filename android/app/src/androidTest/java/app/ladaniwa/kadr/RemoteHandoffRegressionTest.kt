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
private const val WEB_ROOT="https://cdn.jsdelivr.net/gh/ladaniwa/Kadr@9f9e2af5350a70fc5c227c0bf64368694634ad31"
private const val PAGE="$WEB_ROOT/LICENSE"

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
        var live:WebView?=null
        s.awaitStatus("separate website view after explicit entry") { live=browser.findViewWithTag<WebView>("remote-web"); live!=null }
        return checkNotNull(live)
    }
    private fun confirmedButton():View {
        lateinit var button:View
        positive().check { v,missing -> if(missing!=null) throw missing; button=checkNotNull(v); assertTrue(button.isShown) }
        return button
    }
    private fun checkSource(s:ActivityScenario<MainActivity>,browser:KadrRemoteBrowser) {
        s.awaitStatus("current document committed to the native chooser") { browser.findViewWithTag<View>("remote-check")?.isEnabled==true }
        clickTag("remote-check")
    }
    @Test fun separateRealWebViewsAndSingleNativeConfirmationForCurrentDocumentOnly() {
        launch().use { s ->
            initialPanel(s)
            lateinit var browser:KadrRemoteBrowser
            val accepted=mutableListOf<Pair<String,String>>()
            s.onActivity { a ->
                browser=KadrRemoteBrowser(a,false,{true},{page,media -> accepted.add(page to media)},{})
                a.addContentView(browser,ViewGroup.LayoutParams(-1,-1)); denyFixtureBrowserTransport(browser)
                browser.open(PAGE)
            }
            try {
                val site=fixtureView(s,browser)
                s.onActivity {
                    assertNotSame(it.web,site); assertTrue(site.settings.blockNetworkLoads)
                    assertFalse(site.settings.allowFileAccess); assertFalse(site.settings.allowContentAccess)
                }
                val first="$FIXTURE/titled-tracks.mp4"; val next="$FIXTURE/hls/master.m3u8"
                s.onActivity { browser.findViewWithTag<EditText>("remote-address").setText(first) }; clickTag("remote-go")
                val stale=confirmedButton()
                s.onActivity { assertTrue(accepted.isEmpty()); assertNull(it.player); browser.open(next) }
                val fresh=confirmedButton()
                s.onActivity { assertNotSame(fresh,stale); stale.performClick() }
                InstrumentationRegistry.getInstrumentation().waitForIdleSync()
                s.onActivity { assertTrue("retired native consent must be ignored",accepted.isEmpty()); assertNull(it.player) }
                positive().perform(click())
                s.awaitStatus("one native consent for the current link only") { accepted==listOf(next to next) && it.player==null }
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
    private fun publishedFixture(hls:Boolean,fromWebsite:Boolean=false) {
        assumeTrue("public synthetic fixture gate is opt-in",InstrumentationRegistry.getArguments().getString("publicKadrFixture")=="true")
        val cm=app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        assertNotNull("test AVD has active connectivity",cm.activeNetwork)
        assertFalse("use unmetered AVD Wi-Fi; never grant actual cellular usage silently",cm.isActiveNetworkMetered)
        launch().use { s ->
            initialPanel(s); ui.select("sources"); ui.click("open_browser",true)
            val url=if(fromWebsite) "$WEB_ROOT/tests/hls/master.m3u8" else if(hls) "$FIXTURE/hls/master.m3u8" else "$FIXTURE/titled-tracks.mp4"
            if(fromWebsite) {
                // Use a real immutable, authorized HTTPS document. Production correctly rejects data: in the
                // remote view. Only synthetic DOM content is inserted here; navigation/admission and Media3 are real.
                lateinit var browser:KadrRemoteBrowser
                s.onActivity { a ->
                    val entry=checkNotNull(a.window.decorView.findViewWithTag<EditText>("remote-address"))
                    var v:View?=entry; while(v!=null && v !is KadrRemoteBrowser) v=v.parent as? View
                    browser=checkNotNull(v as? KadrRemoteBrowser); entry.setText(PAGE)
                }
                clickTag("remote-go")
                val live=fixtureView(s,browser)
                fun committed(page:String) {
                    s.awaitStatus("authorized live HTTPS page committed: $page") {
                        live.url==page && live.progress==100 && browser.findViewWithTag<View>("remote-check")?.isEnabled==true
                    }
                    awaitValue("no privileged panel channel on the actual HTTPS document") {
                        js(s,{live},"location.href==='$page' && typeof KadrHost==='undefined' && typeof channel==='undefined'")=="true"
                    }
                }
                fun ownVideo() {
                    val script="(() => { const v=document.createElement('video'); v.id='kadr-qa-source'; v.preload='none'; v.controls=true; v.width=320; v.height=180; v.src='$url'; document.body.appendChild(v); return !!v.isConnected; })()"
                    assertEquals("synthetic media attached to the real HTTPS document","true",js(s,{live},script))
                    awaitValue("real HTML5 element selected the allowed currentSrc: $url") {
                        js(s,{live},"document.getElementById('kadr-qa-source').currentSrc==='$url'")=="true"
                    }
                }
                committed(PAGE); ownVideo(); checkSource(s,browser)
                val stale=confirmedButton()
                val next="$PAGE?kadr=second"
                s.onActivity { live.loadUrl(next) }
                committed(next)
                s.onActivity { stale.performClick() }
                InstrumentationRegistry.getInstrumentation().waitForIdleSync()
                s.onActivity { assertNull("replaced HTTPS document cannot authorize previous candidate",it.player) }
                ownVideo(); checkSource(s,browser)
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
    @Test fun publishedHttpsCommittedWebsiteHlsDecodesAfterNativeConfirmation()=publishedFixture(true,true)
    @Test fun publishedHttpsHlsDecodesAfterNativeConfirmation()=publishedFixture(true)
    @Test fun publishedHttpsMp4DecodesAfterNativeConfirmation()=publishedFixture(false)
}
