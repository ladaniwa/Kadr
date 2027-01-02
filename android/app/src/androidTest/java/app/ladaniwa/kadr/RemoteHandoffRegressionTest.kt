package app.ladaniwa.kadr

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.net.ConnectivityManager
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.EditText
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.core.graphics.ColorUtils
import androidx.core.view.WindowCompat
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
        s.awaitStatus("a real candidate has enabled the contextual action") {
            browser.findViewWithTag<View>("remote-check")?.let { it.isEnabled && it.isShown }==true
        }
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
                // The synthetic page deliberately cannot use the network. Let that navigation
                // finish before replacing its direct-link confirmation; do not race its error callback.
                s.awaitStatus("isolated fixture navigation settled") { site.progress==100 }
                fun dialogButton(kind:String,excluded:View?=null):androidx.test.espresso.ViewInteraction {
                    val decor=object:org.hamcrest.TypeSafeMatcher<View>() {
                        override fun describeTo(d:org.hamcrest.Description) {
                            d.appendText("attached, visible, focused native $kind confirmation, not the retired window")
                        }
                        override fun matchesSafely(root:View):Boolean =
                            root!==excluded && root.isAttachedToWindow && root.isShown && root.hasWindowFocus() &&
                            root.findViewById<android.widget.TextView>(android.R.id.message)?.text?.contains(" · $kind")==true
                    }
                    return positive().inRoot(org.hamcrest.Matchers.allOf(
                        androidx.test.espresso.matcher.RootMatchers.isDialog(),
                        androidx.test.espresso.matcher.RootMatchers.withDecorView(decor)))
                }
                fun capture(interaction:androidx.test.espresso.ViewInteraction):View {
                    lateinit var result:View
                    interaction.check { v,e ->
                        if(e!=null) throw e
                        result=checkNotNull(v)
                        assertTrue(result.isShown && result.isAttachedToWindow && result.hasWindowFocus())
                    }
                    return result
                }
                val first="$FIXTURE/titled-tracks.mp4"; val next="$FIXTURE/hls/master.m3u8"
                s.onActivity { browser.findViewWithTag<EditText>("remote-address").setText(first) }; clickTag("remote-go")
                val stale=capture(dialogButton("MP4"))
                lateinit var retiredWindow:View
                s.onActivity {
                    retiredWindow=stale.rootView
                    assertTrue(accepted.isEmpty()); assertNull(it.player); browser.open(next)
                }
                // Dismiss/show happen in the same main-thread turn, but WindowManager detaches
                // the old decor asynchronously. Do not let Espresso choose that unfocused root.
                s.awaitStatus("retired native confirmation detached") {
                    !retiredWindow.isAttachedToWindow && !retiredWindow.hasWindowFocus()
                }
                val freshInteraction=dialogButton("HLS",retiredWindow)
                val fresh=capture(freshInteraction)
                s.onActivity {
                    assertNotSame(fresh,stale); assertNotSame(retiredWindow,fresh.rootView)
                    assertTrue("retired button listener must actually receive the deliberate stale click",stale.performClick())
                }
                InstrumentationRegistry.getInstrumentation().waitForIdleSync()
                s.onActivity { assertTrue("retired native consent must be ignored",accepted.isEmpty()); assertNull(it.player) }
                // Accept only the new visible native HLS dialog through a genuine Espresso click.
                freshInteraction.perform(click())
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
                        live.url==page && live.progress==100
                    }
                    awaitValue("no privileged panel channel on the actual HTTPS document") {
                        js(s,{live},"location.href==='$page' && document.readyState==='complete' && typeof KadrHost==='undefined' && typeof channel==='undefined'")=="true"
                    }
                }
                fun ownVideo() {
                    val script="(() => { const v=document.createElement('video'); v.id='kadr-qa-source'; v.preload='none'; v.controls=true; v.width=320; v.height=180; v.src='$url'; document.body.replaceChildren(v); return !!v.isConnected; })()"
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

    /** Browser UX on genuinely committed first-party HTTPS documents and original silent geometry.
     * The script fixture is inserted by instrumentation only, as in B5. No production test hooks,
     * credential values, HTTP bypass, third-party page access, or synthetic network success. */
    private fun requirePublic() {
        assumeTrue("explicit public Kadr fixture gate",InstrumentationRegistry.getArguments().getString("publicKadrFixture")=="true")
        val cm=app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        assertNotNull(cm.activeNetwork); assertFalse("unmetered disposable test Wi-Fi required",cm.isActiveNetworkMetered)
    }
    private fun browser(s:ActivityScenario<MainActivity>):KadrRemoteBrowser {
        lateinit var b:KadrRemoteBrowser
        s.awaitStatus("native browser has separate controls") { a ->
            var v:View?=a.window.decorView.findViewWithTag<EditText>("remote-address")
            while(v!=null && v !is KadrRemoteBrowser) v=v.parent as? View
            if(v is KadrRemoteBrowser) { b=v; true } else false
        }
        return b
    }
    private fun visit(s:ActivityScenario<MainActivity>,b:KadrRemoteBrowser,page:String) {
        s.onActivity { b.findViewWithTag<EditText>("remote-address").setText(page) }
        clickTag("remote-go")
    }
    private fun committed(s:ActivityScenario<MainActivity>,b:KadrRemoteBrowser,page:String):WebView {
        lateinit var live:WebView
        s.awaitStatus("real committed HTTPS test document") {
            val v=b.findViewWithTag<WebView>("remote-web")
            if(v!=null && v.url==page && v.progress==100) {
                live=v;true
            } else false
        }
        awaitValue("remote document is current and isolated from privileged panel") {
            js(s,{live},"location.href==='$page' && document.readyState==='complete' && typeof KadrHost==='undefined' && typeof channel==='undefined'")=="true"
        }
        s.onActivity { assertNotSame(it.web,live);assertFalse(live.settings.allowFileAccess);assertFalse(live.settings.allowContentAccess) }
        return live
    }
    private fun openPage(s:ActivityScenario<MainActivity>,page:String):Pair<KadrRemoteBrowser,WebView> {
        initialPanel(s); ui.select("sources"); ui.click("open_browser",true)
        val b=browser(s);visit(s,b,page)
        return b to committed(s,b,page)
    }
    private fun cancel()=onView(withId(android.R.id.button2)).perform(click())
    private fun noDialog()=positive().check(androidx.test.espresso.assertion.ViewAssertions.doesNotExist())
    private fun ownMedia(s:ActivityScenario<MainActivity>,web:WebView,url:String) {
        val script="""(() => {
            const old=document.getElementById('kadr-b6-qa-video'); if(old) old.remove();
            const v=document.createElement('video');v.id='kadr-b6-qa-video';
            v.preload='none';v.controls=true;v.width=320;v.height=180;v.src='$url';
            document.body.replaceChildren(v);return !!v.isConnected;
        })()"""
        assertEquals("synthetic test video attached","true",js(s,{web},script))
        awaitValue("HTML5 currentSrc selected by actual browser") {
            js(s,{web},"document.getElementById('kadr-b6-qa-video').currentSrc==='$url'")=="true"
        }
    }
    private fun assertNoOwner(s:ActivityScenario<MainActivity>) {
        s.onActivity { assertNull(it.player);assertFalse(it.deck.isShown) }
    }
    private fun browserLink(s:ActivityScenario<MainActivity>,live:WebView,target:String) {
        // The page's visible full-area HTML anchor is activated by a real Espresso touch, not
        // evaluateJavascript(click), so user-gesture gating is exercised.
        val html="""(() => {
            const a=document.createElement('a');a.href='$target';a.textContent='Open synthetic test page';
            a.style.cssText='position:fixed;inset:0;z-index:100000;background:white;color:black;display:flex;align-items:center;justify-content:center;font:24px sans-serif';
            document.body.replaceChildren(a);return a.isConnected;
        })()"""
        assertEquals("true",js(s,{live},html));clickTag("remote-web")
    }
    private fun confirmNamesHost(host:String) {
        positive().check(androidx.test.espresso.assertion.ViewAssertions.matches(isDisplayed()))
        onView(withText(org.hamcrest.Matchers.containsString(host)))
            .check(androidx.test.espresso.assertion.ViewAssertions.matches(isDisplayed()))
    }

    private fun assertBarContrast(a:MainActivity, surface:View) {
        val color=(surface.background as ColorDrawable).color
        val darkIcons=ColorUtils.calculateLuminance(color) > .179
        val bars=WindowCompat.getInsetsController(a.window,a.window.decorView)
        assertEquals("status icon contrast over the active surface",darkIcons,bars.isAppearanceLightStatusBars)
        assertEquals("navigation icon contrast over the active surface",darkIcons,bars.isAppearanceLightNavigationBars)
    }

    @Test fun emptyBrowserUsesContrastAndHomeRestores() {
        launch().use { s ->
            initialPanel(s); ui.select("sources")
            s.onActivity { a -> assertBarContrast(a,a.home.parent as View) }
            ui.click("open_browser",true)
            val b=browser(s)
            s.onActivity { a ->
                assertTrue(b.isShown)
                assertNull("empty browser must not load a website",b.findViewWithTag<WebView>("remote-web"))
                assertBarContrast(a,b)
                a.onBackPressedDispatcher.onBackPressed()
            }
            s.awaitStatus("native browser closes and Sources returns") { !b.isAttachedToWindow && it.home.isShown }
            s.onActivity { assertBarContrast(it,it.home.parent as View) }
        }
    }

    @Test fun browserSettingsSuspendTheSiteUntilExplicitResume() {
        requirePublic()
        launch().use { s ->
            val page="$PAGE?kadr-b7=settings"
            val (old,live)=openPage(s,page)
            val stale=old.findViewWithTag<View>("remote-settings")
            clickTag("remote-settings")
            ui.await(hasTestTag("screen_settings"))
            s.onActivity { a ->
                assertFalse(old.isAttachedToWindow)
                assertFalse(live.isAttachedToWindow)
                assertNull(a.window.decorView.findViewWithTag<WebView>("remote-web"))
                assertBarContrast(a,a.home.parent as View)
            }
            ui.click("return_browser",true)
            val current=browser(s)
            s.onActivity { a ->
                assertNotSame(old,current)
                stale.performClick()
                assertTrue(current.isShown)
                assertNull(current.findViewWithTag<WebView>("remote-web"))
                assertEquals("cdn.jsdelivr.net",current.findViewWithTag<EditText>("remote-address").text.toString())
                assertBarContrast(a,current)
            }
            clickTag("remote-resume")
            assertNotSame(live,committed(s,current,page))
            assertNoOwner(s)
            clickTag("remote-settings")
            ui.await(hasTestTag("return_browser"))
            s.onActivity { it.onBackPressedDispatcher.onBackPressed() }
            val back=browser(s)
            s.onActivity {
                assertNull(back.findViewWithTag<WebView>("remote-web"))
                assertTrue(back.findViewWithTag<View>("remote-resume").isShown)
            }
            clickTag("remote-close")
            initialPanel(s)
        }
    }

    @Test fun siteNavigationDeclinesUnapprovedDestinationAndReopensHistory() {
        requirePublic()
        launch().use { s ->
            val first="$PAGE?kadr-b6=nav-a"
            val second="$PAGE?kadr-b6=nav-b"
            val foreign="https://raw.githubusercontent.com/ladaniwa/Kadr/9f9e2af5350a70fc5c227c0bf64368694634ad31/LICENSE"
            val (b,live)=openPage(s,first)
            browserLink(s,live,second);committed(s,b,second)
            clickTag("remote-back");committed(s,b,first)
            clickTag("remote-forward");val forward=committed(s,b,second)
            clickTag("remote-reload");committed(s,b,second)
            browserLink(s,forward,foreign)
            confirmNamesHost("raw.githubusercontent.com");cancel()
            committed(s,b,second);assertNoOwner(s);noDialog()
            browserLink(s,committed(s,b,second),foreign)
            confirmNamesHost("raw.githubusercontent.com");positive().perform(click())
            // raw GitHub's genuine CSP deliberately disables scripts. Do not try to bypass it.
            s.awaitStatus("real approved foreign HTTPS destination committed") { a ->
                val w=b.findViewWithTag<WebView>("remote-web")
                w!=null && w!==a.web && w.url==foreign && w.progress==100 &&
                    b.findViewWithTag<View>("remote-check")?.isShown==false
            }
            assertNoOwner(s)
            clickTag("remote-close");ui.await(hasTestTag("screen_sources"));initialPanel(s)
        }
    }

    @Test fun explicitCrossOriginHlsConsentThenReturnsToOriginalPage() {
        requirePublic()
        launch().use { s ->
            val page="$PAGE?kadr-b6=handoff"
            val media="$FIXTURE/hls/master.m3u8"
            val (b,live)=openPage(s,page)
            s.onActivity { assertBarContrast(it,b) }
            // Declining a different site must leave discovery usable in this very document.
            val foreign="$FIXTURE/titled-tracks.mp4"
            browserLink(s,live,foreign)
            confirmNamesHost("raw.githubusercontent.com")
            val old=confirmedButton()
            cancel()
            assertSame(live,committed(s,b,page))
            s.onActivity { old.performClick() }
            assertNoOwner(s);noDialog()
            val delayed="""(() => {
                const play=document.createElement('button'); play.textContent='Play';
                play.style.cssText='position:fixed;inset:0;width:100%;height:100%';
                play.onclick=()=>setTimeout(()=>{
                    const video=document.createElement('video'); video.preload='none'; video.controls=true;
                    video.width=320; video.height=180; video.src='$media';
                    document.body.replaceChildren(video);
                },450);
                document.body.replaceChildren(play); return play.isConnected;
            })()"""
            assertEquals("true",js(s,{live},delayed))
            s.onActivity { assertFalse(b.findViewWithTag<View>("remote-check").isShown) }
            clickTag("remote-web")
            awaitValue("Play inserted selected synthetic video without another navigation") {
                js(s,{live},"location.href==='$page' && document.querySelector('video')?.currentSrc==='$media'")=="true"
            }
            checkSource(s,b);confirmNamesHost("raw.githubusercontent.com");cancel()
            committed(s,b,page);assertNoOwner(s)
            checkSource(s,b);confirmNamesHost("raw.githubusercontent.com");assertNoOwner(s)
            positive().perform(click())
            s.awaitStatus("actual approved second-origin HLS rendered and clock advanced") {
                it.rendered && it.player?.isPlaying==true && (it.player?.currentPosition?:0)>150
            }
            s.onActivity { a ->
                assertEquals(Color.BLACK,(a.deck.background as ColorDrawable).color)
                assertBarContrast(a,a.deck)
            }
            ui.playerClick("play_pause")
            s.awaitStatus("pause preserves decoded owner") { it.player?.playWhenReady==false }
            ui.revealPlayer();ui.node("kadr_player_quality_button").assertIsDisplayed().assertIsEnabled()
            ui.playerClick("back")
            s.awaitStatus("decoder released and browser visible again") {
                it.player==null && !it.deck.isShown && b.isShown && b.findViewWithTag<View>("remote-close")?.isShown==true
            }
            // The browser kept no active network while native playback owned it. Return is explicit.
            s.awaitStatus("explicit resume on prior page offered") { b.findViewWithTag<View>("remote-resume")?.isShown==true }
            s.onActivity { assertNull(b.findViewWithTag<WebView>("remote-web")); assertBarContrast(it,b) }
            clickTag("remote-resume")
            committed(s,b,page);assertNoOwner(s)
            clickTag("remote-close")
            s.awaitStatus("home surface returned with matching system bars") { it.home.isShown }
            s.onActivity { assertBarContrast(it,it.home.parent as View) }
            ui.select("traffic")
            val stats=hasAnyAncestor(hasTestTag("online_playback_stats"))
            compose.onNode(stats and (hasText("Received by the player") or hasText("Принято плеером"))).performScrollTo().assertIsDisplayed()
            compose.onNode(stats and (hasText("No data") or hasText("Нет данных"))).assertDoesNotExist()
        }
    }

    @Test fun unsupportedAndExpiredSyntheticSourcesRemainRecoverable() {
        requirePublic()
        launch().use { s ->
            val page="$PAGE?kadr-b6=unsupported"
            val (b,live)=openPage(s,page)
            s.onActivity { assertFalse(b.findViewWithTag<View>("remote-check").isShown) }
            // An empty synthetic stream requires no device permissions or network.
            val unsupported="""(() => {
                const video=document.createElement('video'); video.controls=true;
                video.width=320; video.height=180; video.srcObject=new MediaStream();
                document.body.replaceChildren(video); return video.isConnected;
            })()"""
            assertEquals("true",js(s,{live},unsupported))
            clickTag("remote-web")
            awaitValue("unsupported-source fallback stays in native browser") {
                var shown=false;s.onActivity { shown=(b.findViewWithTag<android.widget.TextView>("remote-status")?.text?.toString() ?: "").let { it.contains("No compatible",true)||it.contains("MP4/HLS",true)||it.contains("MP4",true) } };shown
            }
            s.onActivity { assertFalse(b.findViewWithTag<View>("remote-check").isShown) }
            noDialog();assertNoOwner(s);committed(s,b,page)
            val missing="$FIXTURE/hls/kadr-b6-qa-missing-4f8d6208.m3u8"
            ownMedia(s,live,missing);clickTag("remote-web");checkSource(s,b);confirmNamesHost("raw.githubusercontent.com")
            positive().perform(click())
            s.awaitStatus("expired/missing source terminates; browser remains available, no endless decoder") {
                it.player==null && !it.deck.isShown && b.isShown && b.findViewWithTag<View>("remote-close")?.isShown==true
            }
            assertNoOwner(s)
            // A safe explicit way back, never silent retry of an expired media URL.
            s.awaitStatus("missing media preserves explicit return to the same page") {
                b.findViewWithTag<View>("remote-resume")?.isShown==true
            }
            clickTag("remote-resume")
            committed(s,b,page);clickTag("remote-close");ui.await(hasTestTag("screen_sources"));initialPanel(s)
        }
    }

    @Test fun persistentFirstPartyFixtureCookieAndStorageColdRelaunch() {
        requirePublic()
        // Run as separate seed and verify instrumentation invocations with adb force-stop
        // between them. The only cookie is our fixed name on a maintainer-owned synthetic page.
        // Never read a CookieManager value into Kotlin, export cookies, or report their contents.
        val phase=InstrumentationRegistry.getArguments().getString("b6CookiePhase")
        assumeTrue("explicit two-phase isolated fixture",phase in setOf("seed","verify"))
        val page="$PAGE?kadr-b6=cookie"
        val persist="(document.cookie.split(';').some(x=>x.trim().startsWith('kadr_b6_qa_persist_4f8d6208=')) && localStorage.getItem('kadr_b6_qa_local_4f8d6208')!==null)"
        val transient="document.cookie.split(';').some(x=>x.trim().startsWith('kadr_b6_qa_session_4f8d6208='))"
        launch().use { s ->
            val (b,live)=openPage(s,page)
            if(phase=="seed") {
                // Standard secure first-party browser storage through an actual visible button,
                // not a real account, direct CookieManager mutation or credential replay.
                val html="""(() => {
                    const btn=document.createElement('button');btn.textContent='Enable synthetic fixture session';
                    btn.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:100000';
                    btn.onclick=()=>{
                        document.cookie='kadr_b6_qa_persist_4f8d6208=fixture; Max-Age=7200; Path=/; Secure; SameSite=Lax';
                        document.cookie='kadr_b6_qa_session_4f8d6208=fixture; Path=/; Secure; SameSite=Lax';
                        localStorage.setItem('kadr_b6_qa_local_4f8d6208','fixture');
                        btn.textContent='Synthetic session enabled';
                    };
                    document.body.replaceChildren(btn); return btn.isConnected;
                })()"""
                assertEquals("true",js(s,{live},html));clickTag("remote-web")
                awaitValue("boolean first-party persistent and session-only fixture markers present") { js(s,{live},"$persist && $transient")=="true" }
                clickTag("remote-reload");val reloaded=committed(s,b,page)
                awaitValue("normal reload retains first-party state") { js(s,{reloaded},"$persist && $transient")=="true" }
                clickTag("remote-close")
                val (_,another)=openPage(s,page)
                awaitValue("a newly created browser retains the persistent first-party session marker") { js(s,{another},persist)=="true" }
                clickTag("remote-close")
            } else {
                // Persistent marker survives true app process restart. Deliberately DO NOT demand
                // persistence of a session-only cookie across process death (website policy).
                awaitValue("real cold app open retained the allowed persistent first-party marker") { js(s,{live},persist)=="true" }
                val cleanup="""(() => {
                    document.cookie='kadr_b6_qa_persist_4f8d6208=; Max-Age=0; Path=/; Secure; SameSite=Lax';
                    document.cookie='kadr_b6_qa_session_4f8d6208=; Max-Age=0; Path=/; Secure; SameSite=Lax';
                    localStorage.removeItem('kadr_b6_qa_local_4f8d6208');return !$persist;
                })()"""
                assertEquals("true",js(s,{live},cleanup));clickTag("remote-close")
            }
            initialPanel(s)
        }
    }

    @Test fun explicitRevocationRetiresPendingNativeConsentWithoutReopeningAnything() {
        launch().use { s ->
            initialPanel(s)
            lateinit var b:KadrRemoteBrowser
            val accepted=mutableListOf<String>()
            s.onActivity { a ->
                b=KadrRemoteBrowser(a,false,{true},{_,media -> accepted.add(media)},{})
                a.addContentView(b,ViewGroup.LayoutParams(-1,-1));b.open("$FIXTURE/titled-tracks.mp4")
            }
            try {
                val retired=confirmedButton()
                s.onActivity { b.revokeBrowser();retired.performClick() }
                noDialog();s.onActivity {
                    assertTrue(accepted.isEmpty());assertNull(it.player)
                    assertNull(b.findViewWithTag<WebView>("remote-web"))
                    assertFalse(b.findViewWithTag<View>("remote-check")?.isEnabled==true)
                    assertFalse(b.findViewWithTag<View>("remote-resume")?.isShown==true)
                }
                initialPanel(s)
            } finally { s.onActivity { (b.parent as? ViewGroup)?.removeView(b);b.dispose() } }
        }
    }
}
