package app.ladaniwa.kadr

import android.content.res.Configuration
import android.graphics.drawable.ColorDrawable
import android.view.View
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.core.graphics.ColorUtils
import androidx.core.view.WindowCompat
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Real launcher, private appearance persistence, empty browser; no site navigation or media. */
class ThemePreferenceUiTest {
    @get:Rule val compose=createEmptyComposeRule()
    private val ui=HorizonUi(compose)
    private val app get()=InstrumentationRegistry.getInstrumentation().targetContext
    private fun launch()=ActivityScenario.launch<MainActivity>(checkNotNull(app.packageManager.getLaunchIntentForPackage(app.packageName))).also {
        ui.await(hasTestTag("screen_sources"))
    }
    private fun isDark(view:View):Boolean = ColorUtils.calculateLuminance((view.background as ColorDrawable).color)<.179
    private fun assertBars(a:MainActivity,dark:Boolean) {
        val controller=WindowCompat.getInsetsController(a.window,a.window.decorView)
        assertEquals(!dark,controller.isAppearanceLightStatusBars)
        assertEquals(!dark,controller.isAppearanceLightNavigationBars)
    }
    private fun choose(theme:ThemePreference) {
        ui.select("settings")
        ui.click("theme_${theme.wire}",scroll=true)
        ui.await(hasTestTag("theme_${theme.wire}") and isSelected())
    }
    private fun checkHome(s:ActivityScenario<MainActivity>,dark:Boolean) {
        s.awaitStatus("Home applied selected theme with readable system bars") {
            val root=it.home.parent as View
            root.background is ColorDrawable && isDark(root)==dark
        }
        s.onActivity { assertBars(it,dark) }
    }
    private fun checkBrowser(s:ActivityScenario<MainActivity>,dark:Boolean) {
        ui.select("sources"); ui.click("open_browser",scroll=true)
        lateinit var browser:KadrRemoteBrowser
        s.awaitStatus("actual empty browser shown") { a ->
            var v:View?=a.window.decorView.findViewWithTag<View>("remote-address")
            while(v!=null && v !is KadrRemoteBrowser) v=v.parent as? View
            if(v is KadrRemoteBrowser) { browser=v; v.isShown } else false
        }
        s.onActivity {
            assertEquals("Browser uses selected app theme, not merely OS theme",dark,isDark(browser))
            assertBars(it,dark)
            assertNull(browser.findViewWithTag<View>("remote-web"))
            it.onBackPressedDispatcher.onBackPressed()
        }
        s.awaitStatus("Home restored") { !browser.isAttachedToWindow && it.home.isShown }
        checkHome(s,dark)
    }
    @Test fun forcedLightDarkSurviveFreshActivityAndThemeBrowserWithoutNetwork() {
        val original=ThemePreferenceStore.read(app)
        try {
            launch().use { s -> choose(ThemePreference.DARK); checkHome(s,true); checkBrowser(s,true) }
            launch().use { s ->
                ui.select("settings"); ui.await(hasTestTag("theme_dark") and isSelected()); checkHome(s,true)
                choose(ThemePreference.LIGHT); checkHome(s,false); checkBrowser(s,false)
            }
            launch().use { s ->
                ui.select("settings"); ui.await(hasTestTag("theme_light") and isSelected()); checkHome(s,false)
                choose(ThemePreference.SYSTEM)
                var systemDark=false
                s.onActivity { systemDark=(it.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES }
                checkHome(s,systemDark); checkBrowser(s,systemDark)
            }
            launch().use { s ->
                ui.select("settings"); ui.await(hasTestTag("theme_system") and isSelected())
                assertEquals(ThemePreference.SYSTEM,ThemePreferenceStore.read(app))
            }
        } finally { assertTrue(ThemePreferenceStore.save(app,original)) }
    }
}
