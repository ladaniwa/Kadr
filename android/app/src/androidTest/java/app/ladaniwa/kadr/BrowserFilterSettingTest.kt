package app.ladaniwa.kadr

import android.content.Context
import android.content.ContextWrapper
import android.content.SharedPreferences
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.isOff
import androidx.compose.ui.test.isOn
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/** Opt-in + persistence through the same settings row an Android user sees. */
class BrowserFilterSettingTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val ui = HorizonUi(compose)
    private val app get() = InstrumentationRegistry.getInstrumentation().targetContext
    private val row = "browser_ad_filter"

    private fun settings(): ActivityScenario<MainActivity> {
        val intent = checkNotNull(app.packageManager.getLaunchIntentForPackage(app.packageName))
        return ActivityScenario.launch<MainActivity>(intent).also {
            ui.await(hasTestTag("screen_sources"))
            ui.select("settings")
            ui.enabled(row)
        }
    }

    @Test fun absentAndWrongTypedOptionsNeverOptIn() {
        // The instrumentation process uses the target UID, which cannot write the test APK's private files.
        // Use a fresh, isolated fixture in the target app's private directory, never the real option.
        val fixtureName = "filter-defaults-fixture-" + java.util.UUID.randomUUID()
        val original = BrowserAdPreference.enabled(app)
        val testContext = object : ContextWrapper(app) {
            override fun getSharedPreferences(name: String, mode: Int): SharedPreferences =
                super.getSharedPreferences(fixtureName, mode)
        }
        val fixture = testContext.getSharedPreferences("fixture", Context.MODE_PRIVATE)
        try {
            assertTrue(fixture.edit().clear().commit())
            assertFalse(fixture.contains("block_intrusive_ads"))
            assertFalse(BrowserAdPreference.enabled(testContext))
            assertTrue(fixture.edit().putString("block_intrusive_ads", "on").commit())
            assertFalse(BrowserAdPreference.enabled(testContext))
            assertTrue(BrowserAdPreference.setEnabled(testContext, true))
            assertTrue(BrowserAdPreference.enabled(testContext))
            assertTrue(BrowserAdPreference.setEnabled(testContext, false))
            assertFalse(BrowserAdPreference.enabled(testContext))
            assertEquals(original, BrowserAdPreference.enabled(app))
        } finally {
            assertTrue(app.deleteSharedPreferences(fixtureName))
        }
    }

    @Test fun toggleSurvivesRelaunch() {
        val original = BrowserAdPreference.enabled(app)
        try {
            settings().use {
                if (original) ui.node(row).assertIsOn() else ui.node(row).assertIsOff()
                ui.click(row, scroll = true)
                ui.await(hasTestTag(row) and (if (original) isOff() else isOn()))
                assertEquals(!original, BrowserAdPreference.enabled(app))
            }
            settings().use {
                if (original) ui.node(row).assertIsOff() else ui.node(row).assertIsOn()
                ui.click(row, scroll = true)
                ui.await(hasTestTag(row) and (if (original) isOn() else isOff()))
                assertEquals(original, BrowserAdPreference.enabled(app))
            }
        } finally {
            assertTrue(BrowserAdPreference.setEnabled(app, original))
        }
    }
}
