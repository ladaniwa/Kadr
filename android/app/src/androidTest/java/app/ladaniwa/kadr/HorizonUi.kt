package app.ladaniwa.kadr

import android.os.SystemClock
import androidx.test.core.app.ActivityScenario
import org.junit.Assert.assertTrue
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.LiveRegionMode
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
    fun has(tag: String) = rule.onAllNodesWithTag(tag).fetchSemanticsNodes().isNotEmpty()
    fun revealPlayer() {
        await(hasTestTag("kadr_player_overlay"))
        if (!has("kadr_player_back")) {
            // Tap actual uncovered movie pixels, not the chrome or a test-only handler.
            node("kadr_player_overlay").performTouchInput { click(androidx.compose.ui.geometry.Offset(width * .23f, height * .36f)) }
        }
        await(hasTestTag("kadr_player_back") and hasClickAction())
    }
    fun playerClick(name: String) {
        revealPlayer()
        click("kadr_player_$name")
    }
    fun playerSeek(ms: Long, durationMs: Long) {
        require(durationMs > 0 && ms in 0L..durationMs)
        revealPlayer()
        val slider = node("kadr_player_timeline").assertIsDisplayed().assertIsEnabled()
        val range = slider.fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].range
        require(range.endInclusive > range.start)
        val target = range.start + (range.endInclusive-range.start) * (ms.toDouble() / durationMs).toFloat()
        slider.performSemanticsAction(SemanticsActions.SetProgress) { action ->
            assertTrue("the visible timeline accepts accessibility progress", action(target))
        }
    }
    fun retainedAction(tag: String): () -> Boolean =
        checkNotNull(node(tag).fetchSemanticsNode().config[SemanticsActions.OnClick].action)
    fun expectText(tag: String, vararg literals: String) {
        val any = literals.map { hasText(it) }.reduce { a, b -> a or b }
        await(hasTestTag(tag) and any)
        node(tag).assertIsDisplayed()
    }
    fun notice(english: String, russian: String) {
        expectText("document_notice", english, russian)
        node("document_notice").assert(SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite))
    }
    fun rendererFailure() = expectText("panel_failure", "The panel process stopped.", "Процесс панели завершился.")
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
