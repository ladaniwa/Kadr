package app.ladaniwa.kadr

import android.view.ViewConfiguration as AndroidViewConfiguration
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Spacer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.AwaitPointerEventScope
import androidx.compose.ui.input.pointer.PointerInputChange
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.IntSize
import kotlin.math.roundToInt

private class GestureActions(
    val tap: () -> Unit, val seekBy: (Long) -> Unit, val zoom: (Boolean) -> Unit,
    val brightness: () -> Float, val volume: () -> Float,
    val setBrightness: (Float) -> Unit, val setVolume: (Float) -> Unit,
    val feedback: (String) -> Unit, val russian: Boolean
)

/**
 * First child of the overlay's Box, underneath (never around) the transport and timeline.
 * The host disables the plane while locked, scrubbing, showing a menu, or using touch exploration.
 * Discoverable controls live above it; a full-screen semantics button would obscure them.
 */
@Composable
internal fun KadrPlayerGestures(
    modifier: Modifier,
    enabled: Boolean,
    onTap: () -> Unit,
    onSeekBy: (deltaMs: Long) -> Unit,
    onZoom: (crop: Boolean) -> Unit,
    brightness: () -> Float,
    volume: () -> Float,
    onBrightness: (Float) -> Unit,
    onVolume: (Float) -> Unit,
    onFeedback: (String) -> Unit = {},
    russian: Boolean = false
) {
    val actions = rememberUpdatedState(GestureActions(onTap, onSeekBy, onZoom, brightness,
        volume, onBrightness, onVolume, onFeedback, russian))
    val doubleTapSlop = AndroidViewConfiguration.get(LocalContext.current).scaledDoubleTapSlop.toFloat()
    val input = if (!enabled) Modifier else Modifier.pointerInput(doubleTapSlop) {
        awaitEachGesture {
            val first = awaitFirstDown()
            val bounds = size
            val firstUp = readStroke(first, bounds, actions) ?: return@awaitEachGesture
            // One detector arbitrates taps, drags and pinches; no delayed click survives disposal.
            val second = withTimeoutOrNull(viewConfiguration.doubleTapTimeoutMillis) { awaitFirstDown() }
            if (size != bounds) return@awaitEachGesture
            if (second == null) {
                actions.value.tap()
                return@awaitEachGesture
            }
            if (readStroke(second, bounds, actions) == null) return@awaitEachGesture
            val delta = PlayerControlPolicy.doubleTapDelta(
                first.position.x, first.position.y, second.position.x, second.position.y,
                bounds.width.toFloat(), second.uptimeMillis - firstUp,
                viewConfiguration.doubleTapMinTimeMillis, viewConfiguration.doubleTapTimeoutMillis, doubleTapSlop
            )
            val a = actions.value
            if (delta == null) a.tap() else a.seekBy(delta)
        }
    }
    Spacer(modifier.testTag("playerGestureSurface").then(input))
}

private suspend fun AwaitPointerEventScope.readStroke(
    down: PointerInputChange, bounds: IntSize, actions: State<GestureActions>
): Long? {
    val stroke = PlayerSurfaceStroke(down.position.x, down.position.y,
        bounds.width.toFloat(), bounds.height.toFloat(), viewConfiguration.touchSlop)
    var base: Float? = null
    var lastPercent: Int? = null
    fun adjust(drag: LevelDrag?) {
        if (drag == null) return
        val a = actions.value
        val left = drag.level == PlayerLevel.BRIGHTNESS
        val start = base ?: (if (left) a.brightness() else a.volume()).also { base = it }
        val level = drag.target(start) ?: return
        val percent = (level * 100f).roundToInt()
        if (percent == lastPercent) return
        lastPercent = percent
        if (left) a.setBrightness(percent / 100f) else a.setVolume(percent / 100f)
        val label = if (left) {
            if (a.russian) "Яркость" else "Brightness"
        } else {
            if (a.russian) "Громкость" else "Volume"
        }
        a.feedback("$label $percent%")
    }

    var event = currentEvent
    while (true) {
        val changes = event.changes
        if (size != bounds || changes.any { it.isConsumed }) return null
        val pressed = changes.filter { it.pressed }
        when (pressed.size) {
            0 -> {
                val up = changes.firstOrNull { it.id == down.id && it.previousPressed } ?: return null
                adjust(stroke.move(up.position.x, up.position.y))
                changes.forEach { it.consume() }
                return up.uptimeMillis.takeIf {
                    stroke.isTap(it - down.uptimeMillis, viewConfiguration.longPressTimeoutMillis)
                }
            }
            1 -> {
                val p = pressed[0]
                if (p.id != down.id) stroke.cancel()
                adjust(stroke.move(p.position.x, p.position.y))
            }
            2 -> {
                val (p, q) = pressed
                val crop = stroke.pinch(p.id.value, q.id.value, (p.position - q.position).getDistance())
                if (crop != null) {
                    val a = actions.value
                    a.zoom(crop)
                    a.feedback(if (crop) {
                        if (a.russian) "Заполнить экран" else "Fill screen"
                    } else {
                        if (a.russian) "Вписать в экран" else "Fit to screen"
                    })
                }
            }
            else -> stroke.cancel()
        }
        changes.forEach { it.consume() }
        event = awaitPointerEvent()
    }
}
