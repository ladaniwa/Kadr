package app.ladaniwa.kadr

import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Color
import android.view.KeyEvent
import android.view.View
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/** No mock navigation, injected theme or test Activity. Launch through the APK's real launcher. */
@RunWith(AndroidJUnit4::class)
class HorizonShellTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val ui = HorizonUi(compose)
    private val instrumentation get() = InstrumentationRegistry.getInstrumentation()
    private val app get() = instrumentation.targetContext
    private fun launch(): ActivityScenario<MainActivity> {
        val intent = checkNotNull(app.packageManager.getLaunchIntentForPackage(app.packageName))
        assertEquals(MainActivity::class.java.name, intent.component?.className)
        return ActivityScenario.launch<MainActivity>(intent).also {
            ui.await(hasTestTag("screen_sources"))
        }
    }
    private fun back() = instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)

    @Test fun nativeDestinationsAndBack() {
        launch().use { s ->
            ui.node("screen_sources").assertIsDisplayed()
            s.onActivity {
                assertTrue(it.web.isAttachedToWindow)
                assertFalse(it.web.isShown)
                assertFalse(it.web.isFocusable)
                assertEquals(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS, it.web.importantForAccessibility)
            }
            ui.select("sources")
            // Saved sites may vary; each source entry still requires deliberate user action.
            ui.node("open_document").assertHasClickAction()
            ui.node("open_browser").performScrollTo().assertIsDisplayed().assertHasClickAction()
            ui.node("saved_site_new").performScrollTo().assertIsDisplayed()
            s.onActivity {
                assertNull(it.player); assertFalse(it.web.isShown)
                assertNull(it.window.decorView.findViewWithTag<View>("remote-web"))
            }
            ui.select("library")
            back()
            ui.await(hasTestTag("screen_sources"))

            ui.select("traffic")
            val noData = hasText("No data") or hasText("Нет данных")
            compose.onNode(noData).performScrollTo().assertIsDisplayed()
            compose.onAllNodes(hasAnyAncestor(hasTestTag("screen_traffic")) and hasClickAction()).assertCountEquals(0)
            ui.select("settings")
            ui.node("lang_system").performScrollTo().assertIsDisplayed()
            back()
            ui.await(hasTestTag("screen_sources"))
            s.onActivity { assertNull(it.player) }
            back()
            // Root Back may finish the Activity OR background its task on Android 12+.
            compose.waitUntil(timeoutMillis = 15_000) {
                s.state == Lifecycle.State.CREATED || s.state == Lifecycle.State.DESTROYED
            }
        }
    }

    @Test fun savedSiteIsAnInertOriginAndSurvivesActivityRelaunch() {
        val host="cdn.jsdelivr.net"
        launch().use { s ->
            ui.click("saved_site_new",true)
            val field=ui.node("saved_site_address")
            field.performScrollTo().performTextInput("https://$host/path?query=fixture")
            ui.click("saved_site_add",true)
            ui.await(hasTestTag("saved_site_error"))
            // The production shelf itself must reveal the message once the IME animation settles.
            // Do not scroll the error into view from the test.
            compose.waitUntil(timeoutMillis=15_000) { ui.node("saved_site_error").isDisplayed() }
            ui.node("saved_site_error").assertIsDisplayed()
            ui.node("saved_site_open_0").assertDoesNotExist()
            field.performScrollTo().performClick().performTextClearance();field.performTextInput(host)
            ui.click("saved_site_add",true)
            ui.await(hasTestTag("saved_site_open_0"))
            ui.node("saved_site_open_0").performScrollTo().assertIsDisplayed().assertTextContains(host)
            s.onActivity { assertNull(it.player);assertNull(it.window.decorView.findViewWithTag<View>("remote-web")) }
        }
        launch().use { s ->
            ui.await(hasTestTag("saved_site_open_0"))
            ui.node("saved_site_open_0").performScrollTo().assertTextContains(host)
            s.onActivity { assertNull(it.player);assertNull(it.window.decorView.findViewWithTag<View>("remote-web")) }
            // A saved origin never independently starts traffic. Remove the exact test only.
            ui.click("saved_site_remove_0",true)
            compose.waitUntil(timeoutMillis=15_000) { !ui.has("saved_site_open_0") }
        }
    }

    @Test fun languageSelectionSurvivesRelaunchAndRestoresSystem() {
        // Each .close() ends the Activity and releases its ViewModel. This tests a
        // fresh Activity/VM load of the durable preference, not an OS process kill.
        launch().use {
            ui.select("settings")
            ui.click("lang_ru", scroll = true)
            ui.node("lang_ru").assertIsSelected()
            ui.node("nav_settings").assertTextContains("Настройки")
        }
        launch().use {
            ui.select("settings")
            ui.await(hasTestTag("lang_ru") and isSelected())
            ui.node("nav_settings").assertTextContains("Настройки")
            ui.click("lang_en", scroll = true)
            ui.node("lang_en").assertIsSelected()
            ui.node("nav_settings").assertTextContains("Settings")
        }
        launch().use {
            ui.select("settings")
            ui.await(hasTestTag("lang_en") and isSelected())
            ui.node("nav_settings").assertTextContains("Settings")
            ui.click("lang_system", scroll = true)
            ui.node("lang_system").assertIsSelected()
        }
        launch().use {
            ui.select("settings")
            ui.await(hasTestTag("lang_system") and isSelected())
            val systemRussian = app.resources.configuration.locales[0].language == "ru"
            ui.node("nav_settings").assertTextContains(if (systemRussian) "Настройки" else "Settings")
        }
    }

    @Test fun adaptiveRotationRetainsSelectedSectionAndTheme() {
        launch().use { s ->
            ui.select("settings")
            for ((requested, actual) in listOf(
                ActivityInfo.SCREEN_ORIENTATION_PORTRAIT to Configuration.ORIENTATION_PORTRAIT,
                ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE to Configuration.ORIENTATION_LANDSCAPE,
                ActivityInfo.SCREEN_ORIENTATION_PORTRAIT to Configuration.ORIENTATION_PORTRAIT
            )) {
                s.onActivity { it.requestedOrientation = requested }
                s.awaitStatus("window rotated to orientation $actual") {
                    it.resources.configuration.orientation == actual && it.home.isLaidOut &&
                        (it.home.width > it.home.height) == (actual == Configuration.ORIENTATION_LANDSCAPE)
                }
                ui.await(hasTestTag("home_safe_bounds"))
                val safeWidthPx=ui.node("home_safe_bounds").fetchSemanticsNode().size.width
                var availableWidthDp = 0f
                var dark = false
                s.onActivity {
                    availableWidthDp = safeWidthPx / it.resources.displayMetrics.density
                    dark = (it.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
                        Configuration.UI_MODE_NIGHT_YES
                }
                val expectedMode = InstrumentationRegistry.getArguments().getString("expectNight")
                if (expectedMode != null) {
                    assertTrue("expectNight must be light or dark", expectedMode in setOf("light", "dark"))
                    assertEquals("Activity must receive requested system mode", expectedMode == "dark", dark)
                }
                val expected = if (availableWidthDp >= 600f) "nav_rail" else "nav_bar"
                ui.await(hasTestTag(expected))
                ui.node(expected).assertIsDisplayed()
                ui.node(if (expected == "nav_rail") "nav_bar" else "nav_rail").assertDoesNotExist()
                ui.node("screen_settings").assertIsDisplayed()
                ui.node("nav_settings").assertIsSelected()
                ui.node("lang_en").performScrollTo().assertIsDisplayed()
                verifyRenderedTheme(dark)
                captureIfRequested(actual, dark)
            }
            s.recreate()
            ui.await(hasTestTag("screen_settings"))
            ui.node("nav_settings").assertIsSelected()
        }
    }

    private fun verifyRenderedTheme(dark: Boolean) {
        // Sample a grid across the actual rendered settings screen rather than
        // comparing against constants supplied by the theme implementation.
        val bitmap = checkNotNull(ui.node("screen_settings").captureToImage().asAndroidBitmap()
            .copy(Bitmap.Config.ARGB_8888, false))
        try {
            val values = mutableListOf<Float>()
            for (i in 1..15) for (j in 1..15)
                values += Color.luminance(bitmap.getPixel(bitmap.width*i/16, bitmap.height*j/16))
            val median = values.sorted()[values.size/2]
            assertTrue("Rendered settings median luminance=$median, system dark=$dark",
                if (dark) median < .3f else median > .5f)
        } finally { bitmap.recycle() }
    }

    private fun captureIfRequested(orientation: Int, dark: Boolean) {
        if (InstrumentationRegistry.getArguments().getString("captureScreens") != "true") return
        val dir = File(app.cacheDir, "horizon-ui-qa")
        assertTrue(dir.isDirectory || dir.mkdirs())
        val shape = if (orientation == Configuration.ORIENTATION_LANDSCAPE) "landscape" else "portrait"
        val mode = if (dark) "dark" else "light"
        val bitmap = checkNotNull(instrumentation.uiAutomation.takeScreenshot())
        try {
            File(dir, "settings-$shape-$mode.png").outputStream().use {
                assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
            }
        } finally { bitmap.recycle() }
    }
}
