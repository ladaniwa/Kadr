package app.ladaniwa.kadr

import android.os.SystemClock
import android.view.View
import androidx.test.core.app.ActivityScenario
import org.junit.Assert.assertTrue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.ComposeTestRule

/** User-facing native Compose semantics, separate from probes of the actual WebView transport. */
internal class HorizonUi(private val rule: ComposeTestRule) {
    fun node(tag: String) = rule.onNodeWithTag(tag)
    fun await(matcher: SemanticsMatcher) {
        rule.waitUntil(timeoutMillis = 20_000) {
            rule.onAllNodes(matcher).fetchSemanticsNodes().isNotEmpty()
        }
    }
    fun enabled(tag: String) = await(hasTestTag(tag) and isEnabled() and hasClickAction())
    fun click(tag: String, scroll: Boolean = false) {
        enabled(tag)
        if (scroll) node(tag).performScrollTo()
        node(tag).assertIsDisplayed().assertIsEnabled().performClick()
    }
    fun retainedAction(tag: String): () -> Boolean =
        checkNotNull(node(tag).fetchSemanticsNode().config[SemanticsActions.OnClick].action)
    fun expectText(tag: String, vararg literals: String) {
        val any = literals.map { hasText(it) }.reduce { a, b -> a or b }
        await(hasTestTag(tag) and any)
        node(tag).performScrollTo().assertIsDisplayed()
    }
    fun select(tab: String) {
        click("nav_$tab")
        await(hasTestTag("screen_$tab"))
        node("nav_$tab").assertIsSelected()
        node("screen_$tab").assertIsDisplayed()
    }
}

internal fun ActivityScenario<MainActivity>.awaitStatus(label: String, condition: (MainActivity) -> Boolean) {
    val end = SystemClock.elapsedRealtime() + 20_000
    while (true) {
        var ok = false
        onActivity { ok = condition(it) }
        if (ok) return
        assertTrue(label, SystemClock.elapsedRealtime() < end)
        SystemClock.sleep(50)
    }
}

internal fun ActivityScenario<MainActivity>.expectNotice(english: String, russian: String) =
    awaitStatus("Expected visible localized status: $english") {
        it.documentNotice.isShown && it.documentNotice.text.toString() in setOf(english, russian) &&
            it.documentNotice.accessibilityLiveRegion == View.ACCESSIBILITY_LIVE_REGION_POLITE
    }

internal fun ActivityScenario<MainActivity>.expectRendererFailure() =
    awaitStatus("Localized renderer-specific recovery is visible") {
        it.restart.isShown && it.restart.isEnabled && it.banner.isShown &&
            it.banner.text.toString() in setOf("The panel process stopped.", "Процесс панели завершился.")
    }
