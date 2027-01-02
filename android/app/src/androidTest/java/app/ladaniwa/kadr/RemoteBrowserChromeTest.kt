package app.ladaniwa.kadr

import android.content.res.Configuration
import android.view.View
import android.widget.EditText
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import kotlin.math.roundToInt

/** Exercises actual Android Views. No site, WebView, remote URLs or decoder is touched. */
class RemoteBrowserChromeTest {
    private fun launch() = InstrumentationRegistry.getInstrumentation().targetContext.let { ctx ->
        ActivityScenario.launch<MainActivity>(checkNotNull(ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)))
    }

    @Test fun candidateOnlyAppearsOnEvidenceAndEditingDoesNotNavigate() {
        launch().use { s -> s.onActivity { a ->
            val events=mutableListOf<String>()
            val bar=RemoteBrowserChrome(a, true, { events.add("close") }, { events.add("open:"+it) },
                { events.add("back") }, { events.add("forward") }, { events.add("reload") }, { events.add("handoff") }, { events.add("settings") })
            fun btn(tag:String)=checkNotNull(bar.findViewWithTag<View>(tag))
            fun place(w:Int) {
                val px=(w*bar.resources.displayMetrics.density).roundToInt()
                bar.measure(View.MeasureSpec.makeMeasureSpec(px,View.MeasureSpec.EXACTLY),View.MeasureSpec.UNSPECIFIED)
                bar.layout(0,0,bar.measuredWidth,bar.measuredHeight)
            }
            place(393)
            assertEquals(View.GONE,btn("remote-check").visibility)
            assertEquals(View.GONE,btn("remote-status").visibility)
            bar.setAddress("https://example.org/title")
            assertEquals("example.org",bar.address.text.toString())
            bar.setNavigation(true,true,true)
            bar.setCandidateAvailable(true)
            place(640)
            val handoff=btn("remote-check")
            val target=(48*bar.resources.displayMetrics.density).roundToInt()
            assertEquals(View.VISIBLE,handoff.visibility); assertTrue(handoff.isEnabled)
            assertTrue(handoff.measuredHeight>=target && handoff.measuredWidth>=target)
            assertEquals("Открыть видео в Kadr",handoff.contentDescription)
            assertTrue(events.isEmpty())
            btn("remote-back").performClick(); btn("remote-forward").performClick()
            btn("remote-reload").performClick(); handoff.performClick()
            assertEquals(listOf("back","forward","reload","handoff"),events)
            bar.setCandidateAvailable(false)
            assertEquals(View.GONE,handoff.visibility); assertFalse(handoff.isEnabled)
            handoff.performClick()
            assertEquals(4,events.size)
            bar.address.setText("my draft")
            bar.setCandidateAvailable(true); place(280)
            assertEquals(View.GONE,handoff.visibility)
            assertEquals("my draft",bar.address.text.toString())
            btn("remote-go").performClick(); assertEquals("open:my draft",events.last())
            val settings=btn("remote-settings")
            assertEquals(View.VISIBLE,settings.visibility)
            assertTrue(settings.width>=target && settings.height>=target)
            assertEquals("Настройки",settings.contentDescription)
            settings.performClick()
            assertEquals("settings",events.last())
            assertEquals("my draft",bar.address.text.toString())
            bar.setNotice("Сеть недоступна")
            assertEquals(View.VISIBLE,btn("remote-status").visibility)
            bar.setNotice(null); assertEquals(View.GONE,btn("remote-status").visibility)
        }}
    }

    @Test fun compactNavigationKeepsAnEditableFieldAndOneToolbarInBothSchemes() {
        launch().use { s -> s.onActivity { a ->
            for(night in listOf(Configuration.UI_MODE_NIGHT_NO, Configuration.UI_MODE_NIGHT_YES)) {
                val cfg=Configuration(a.resources.configuration).apply {
                    uiMode=(uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or night
                    fontScale=2f
                }
                val c=a.createConfigurationContext(cfg)
                val bar=RemoteBrowserChrome(c,false,{},{},{},{},{},{})
                bar.setAddress("https://example.org"); bar.setNavigation(true,true,true); bar.setCandidateAvailable(true)
                val d=c.resources.displayMetrics.density
                val w=(280*d).roundToInt()
                bar.measure(View.MeasureSpec.makeMeasureSpec(w,View.MeasureSpec.EXACTLY),View.MeasureSpec.UNSPECIFIED)
                bar.layout(0,0,w,bar.measuredHeight)
                val menu=bar.findViewWithTag<View>("remote-menu")
                val media=bar.findViewWithTag<View>("remote-check")
                val address=bar.findViewWithTag<EditText>("remote-address")
                assertEquals(View.VISIBLE,menu.visibility); assertEquals(View.VISIBLE,media.visibility)
                assertTrue(address.measuredWidth>=(48*d).roundToInt()); assertTrue(address.measuredHeight>=(48*d).roundToInt())
                assertEquals(menu.parent,media.parent)
                assertTrue("content has one row without an ever-present footer",bar.measuredHeight<=100*d)
                assertFalse(address.isSaveEnabled); assertEquals(View.IMPORTANT_FOR_AUTOFILL_NO,address.importantForAutofill)
                assertNotEquals(bar.surfaceColor,bar.inkColor)
            }
        } }
    }
}
