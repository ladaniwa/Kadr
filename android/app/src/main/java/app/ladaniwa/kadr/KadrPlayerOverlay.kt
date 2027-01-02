@file:OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)

package app.ladaniwa.kadr

import android.view.accessibility.AccessibilityManager
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalAccessibilityManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlin.math.floor
import kotlin.math.ceil

/** Presentation values for exactly one engine lifetime. No Player, Activity or document URI. */
internal data class PlayerOverlayState(
    val sessionId: Long,
    val title: String,
    val russian: Boolean = false,
    val playing: Boolean = false,
    val playWhenReady: Boolean = playing,
    val canPlay: Boolean = true,
    val positionMs: Long = 0L,
    val durationMs: Long = -1L,
    val seekable: Boolean = false,
    val buffering: Boolean = false,
    val speed: Float = 1f,
    val crop: Boolean = false,
    val locked: Boolean = false,
    val canPip: Boolean = false,
    val canSpeed: Boolean = true,
    val fullscreen: Boolean = false,
    val tracks: PlayerTrackSnapshot = PlayerTrackSnapshot(),
    val brightness: Float? = null,
    val volume: Float? = null,
    val feedback: String? = null,
) {
    override fun toString() = "PlayerOverlayState(<private>)"
}

/** Host callbacks are bound to the session which produced them, including retained accessibility actions. */
internal class PlayerOverlayActions(
    val onBack: () -> Unit,
    val onTogglePlay: () -> Unit,
    val onSeekTo: (Long) -> Unit,
    val onSkip: (Long) -> Unit,
    val onSpeed: (Float) -> Unit,
    val onFit: (Boolean) -> Unit,
    val onLock: (Boolean) -> Unit,
    val onPip: () -> Unit,
    val onTrack: (String) -> Unit,
    val onBrightness: (Float) -> Unit = {},
    val onVolume: (Float) -> Unit = {},
    val onFullscreen: () -> Unit,
)

internal object PlayerTimeline {
    fun fraction(position: Long, duration: Long): Float =
        if (duration <= 0) 0f else (position.coerceIn(0L, duration).toDouble() / duration).toFloat()

    fun target(fraction: Float, duration: Long): Long? =
        if (duration <= 0 || !fraction.isFinite()) null
        else (fraction.coerceIn(0f, 1f).toDouble() * duration).toLong().coerceIn(0L, duration)

    fun clock(ms: Long): String {
        if (ms < 0) return "--:--"
        val seconds = ms / 1000
        fun two(n: Long) = n.toString().padStart(2, '0')
        return if (seconds >= 3600) "${seconds / 3600}:${two(seconds / 60 % 60)}:${two(seconds % 60)}"
        else "${seconds / 60}:${two(seconds % 60)}"
    }
}

internal enum class PlayerMenu { SPEED, TRACKS, QUALITY, MORE }
internal val PlayerInk = Color(0xFFF6F4F0)
internal val PlayerAmber = Color(0xFFFFCA9C)
internal val PlayerMuted = Color(0xFFBEBCC2)
internal val PlayerGlass = Color(0xB8202026)
internal val LocalChromeInteractive = staticCompositionLocalOf { true }
internal fun Boolean.playerWord(ru: String, en: String) = if (this) ru else en
internal fun speedLabel(value: Float, ru: Boolean): String {
    val text = value.toString().removeSuffix(".0")
    return (if (ru) text.replace('.', ',') else text) + "×"
}

@Composable
private fun touchExploration(): Boolean {
    val context = LocalContext.current
    val manager = remember(context) { context.getSystemService(AccessibilityManager::class.java) }
    var enabled by remember(manager) { mutableStateOf(manager?.isTouchExplorationEnabled == true) }
    DisposableEffect(manager) {
        val listener = AccessibilityManager.TouchExplorationStateChangeListener { enabled = it }
        manager?.addTouchExplorationStateChangeListener(listener)
        enabled = manager?.isTouchExplorationEnabled == true
        onDispose { manager?.removeTouchExplorationStateChangeListener(listener) }
    }
    return enabled
}

/** Transparent chrome only: the host draws actual video and subtitles beneath this Compose layer. */
@Composable
internal fun KadrPlayerOverlay(
    state: PlayerOverlayState,
    actions: PlayerOverlayActions,
    modifier: Modifier = Modifier,
    onSubtitleChrome: (CaptionChromeArea?) -> Unit = {},
    gestureLayer: @Composable (Modifier, () -> Unit, Boolean) -> Unit = { plane, tap, enabled ->
        val currentTap by rememberUpdatedState(tap)
        Box(plane.pointerInput(enabled) { if (enabled) detectTapGestures(onTap = { currentTap() }) })
    },
) = key(state.sessionId) {
    val ru = state.russian
    val reportCaptionChrome by rememberUpdatedState(onSubtitleChrome)
    val chromeInsets = WindowInsets.safeDrawing.union(WindowInsets.mandatorySystemGestures)
    val explore = touchExploration()
    val keyboard = LocalInputModeManager.current.inputMode == InputMode.Keyboard
    val pinned = explore || keyboard
    val timeout = LocalAccessibilityManager.current?.calculateRecommendedTimeoutMillis(
        originalTimeoutMillis = 4_000L, containsIcons = true, containsText = true, containsControls = true,
    ) ?: 4_000L
    var visible by remember { mutableStateOf(true) }
    var menu by remember { mutableStateOf<PlayerMenu?>(null) }
    var preview by remember { mutableStateOf<Float?>(null) }
    var activity by remember { mutableIntStateOf(0) }
    val timelineInput = remember { MutableInteractionSource() }
    val dragging by timelineInput.collectIsDraggedAsState()
    val pressing by timelineInput.collectIsPressedAsState()
    val seekable = state.seekable && state.durationMs > 0
    val show = { visible = true; activity++; Unit }
    val dismiss = { menu = null; show() }
    val back = {
        when {
            menu != null -> dismiss()
            state.locked -> { actions.onLock(false); show() }
            else -> actions.onBack()
        }
    }
    BackHandler(onBack = back)
    LaunchedEffect(state.playing, pinned, state.locked) {
        if (!state.playing || pinned || !state.locked) {
            // Unlock, pause and enabling TalkBack reveal controls, but position ticks never reset the timer.
            visible = true
        }
        if (state.locked) { menu = null; preview = null }
    }
    LaunchedEffect(seekable) { if (!seekable) preview = null }
    val canHide = PlayerControlPolicy.mayAutoHide(
        state.playing, visible, state.locked, menu != null, preview != null || dragging || pressing, pinned
    )
    LaunchedEffect(canHide, activity, timeout) {
        if (canHide) { delay(timeout); visible = false }
    }
    fun open(which: PlayerMenu) { show(); menu = which }
    val activeChrome = !state.locked && (visible || pinned || !state.playing || menu != null)
    Box(modifier.fillMaxSize().semantics { testTagsAsResourceId = true }.testTag("kadr_player_overlay")) {
        gestureLayer(Modifier.matchParentSize(), {
            if (!state.locked && !explore && menu == null) {
                if (state.playing && visible) visible = false else show()
            }
        }, !state.locked && !explore && menu == null && preview == null && !dragging && !pressing)
        // Compose's normal motion-duration scale is inherited from the window; zero snaps.
        // Lock and a modal remove interactive controls immediately, even during the exit fade.
        if (!state.locked && menu == null) AnimatedVisibility(visible = activeChrome, modifier = Modifier.fillMaxSize(),
            enter = fadeIn(tween(150)), exit = fadeOut(tween(150))) {
            // Keep real control bounds through the exit animation, then let the
            // captions return to the movie's ordinary bottom margin.
            DisposableEffect(Unit) { onDispose { reportCaptionChrome(null) } }
            CompositionLocalProvider(LocalChromeInteractive provides activeChrome) {
            Box(Modifier.fillMaxSize().then(if (!activeChrome) Modifier.clearAndSetSemantics {} else Modifier)) {
            // Local gradients, not an opaque player background; the center stays clear while watching.
            Box(Modifier.align(Alignment.TopCenter).fillMaxWidth().fillMaxHeight(.27f).background(
                Brush.verticalGradient(listOf(Color.Black.copy(alpha = .86f), Color.Transparent))))
            Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().fillMaxHeight(.32f).background(
                Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = .88f)))))
            BoxWithConstraints(Modifier.fillMaxSize().windowInsetsPadding(chromeInsets)) {
                val short = maxHeight < 260.dp
                val inset = if (maxWidth >= 600.dp) 24.dp else 12.dp
                val toolbarWidth = (maxWidth - inset * 2).value
                val toolbarHeight = maxHeight.value
                // In a short wide window, fit the time (144dp), the fullscreen
                // touch target (48dp), and at least 96dp for seeking on one row.
                // Narrow windows show the time above rather than squeeze the slider.
                val inlineTime = short && toolbarWidth >= 288f
                val compact = maxWidth < 320.dp || LocalDensity.current.fontScale >= 1.6f
                val previewMs = preview?.let { PlayerTimeline.target(it, state.durationMs) }
                Column(Modifier.fillMaxSize().padding(horizontal = inset)) {
                    PlayerChromeToolbar(state, actions, toolbarWidth, toolbarHeight, back, show, ::open,
                        Modifier.captionObstruction(CaptionChromePart.Header) { reportCaptionChrome(it) })
                    Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
                        Transport(state, actions, seekable, compact || short, show,
                            Modifier.captionObstruction(CaptionChromePart.Transport) { reportCaptionChrome(it) })
                    }
                    Column(Modifier.align(Alignment.CenterHorizontally).widthIn(max = 1000.dp).fillMaxWidth()
                        .captionObstruction(CaptionChromePart.Timeline) { reportCaptionChrome(it) }) {
                        val time = PlayerTimeline.clock(previewMs ?: state.positionMs) + "  /  " + PlayerTimeline.clock(state.durationMs)
                        if (!inlineTime) Text(time, Modifier.padding(start = 6.dp).testTag("kadr_player_time"),
                            color = PlayerInk, fontSize = 14.sp, fontWeight = FontWeight.Medium,
                            maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            if (inlineTime) Text(time, Modifier.widthIn(max = 144.dp).padding(end = 8.dp).testTag("kadr_player_time"),
                                color = PlayerInk, fontSize = 14.sp, fontWeight = FontWeight.Medium,
                                maxLines = 1, overflow = TextOverflow.Ellipsis)
                            val description = ru.playerWord("Позиция воспроизведения", "Playback position")
                            Slider(
                                value = preview ?: PlayerTimeline.fraction(state.positionMs, state.durationMs),
                                onValueChange = { if (seekable && it.isFinite()) { preview = it.coerceIn(0f, 1f); show() } },
                                onValueChangeFinished = {
                                    val value = preview
                                    preview = null
                                    value?.let { PlayerTimeline.target(it, state.durationMs) }?.let(actions.onSeekTo)
                                    show()
                                },
                                enabled = activeChrome && seekable, interactionSource = timelineInput,
                                modifier = Modifier.weight(1f).heightIn(min = 48.dp).testTag("kadr_player_timeline").semantics {
                                    contentDescription = description
                                    stateDescription = PlayerTimeline.clock(previewMs ?: state.positionMs)
                                    // A11y/keyboard can seek without a touch-drag end. Commit one real seek.
                                    if (activeChrome && seekable) setProgress { value ->
                                        val target = PlayerTimeline.target(value, state.durationMs)
                                        if (target != null) { preview = null; actions.onSeekTo(target); show(); true } else false
                                    }
                                },
                                colors = SliderDefaults.colors(thumbColor = PlayerAmber, activeTrackColor = PlayerAmber,
                                    inactiveTrackColor = Color.White.copy(alpha = .38f)),
                            )
                            PlayerIconButton(if (state.fullscreen) PlayerIcon.EXIT_FULLSCREEN else PlayerIcon.FULLSCREEN,
                                if (state.fullscreen) ru.playerWord("Выйти из полноэкранного режима", "Exit fullscreen")
                                else ru.playerWord("Во весь экран в горизонтальном режиме", "Fullscreen in landscape"),
                                "kadr_player_fullscreen", { show(); actions.onFullscreen() })
                        }
                    }
                }
            }
        }
        }
        }
        if (state.locked) {
            DisposableEffect(Unit) { onDispose { reportCaptionChrome(null) } }
            Box(Modifier.align(Alignment.TopEnd).windowInsetsPadding(chromeInsets).padding(12.dp)
                .captionObstruction(CaptionChromePart.Header) { reportCaptionChrome(it) }) {
                PlayerTextChip(ru.playerWord("Разблокировать", "Unlock"), ru.playerWord("Разблокировать экран", "Unlock screen"),
                    "kadr_player_unlock", { actions.onLock(false); show() }, PlayerIcon.UNLOCK)
            }
        } else if (menu == null) {
            val message = state.feedback?.takeIf { it.isNotBlank() }
                ?: if (state.buffering) ru.playerWord("Загрузка…", "Buffering…") else null
            if (message != null) {
                // Drawn after chrome, but never a pointer target or a reason to steal TalkBack focus.
                Box(Modifier.align(Alignment.Center).safeDrawingPadding().offset(y = (-58).dp)
                    .clip(CircleShape).background(PlayerGlass).padding(horizontal = 16.dp, vertical = 8.dp)) {
                    Text(message, color = PlayerInk, style = MaterialTheme.typography.labelLarge, maxLines = 2)
                }
            }
        }
        menu?.let { type ->
            KadrPlayerMenu(type, state, actions, dismiss)
        }
    }
}

/** Full measured, not clipped, bounds in the full-window overlay's own coordinates. */
private fun Modifier.captionObstruction(part:CaptionChromePart,report:(CaptionChromeArea)->Unit):Modifier =
    onGloballyPositioned { coordinates ->
        if(coordinates.isAttached) {
            val root=coordinates.findRootCoordinates().size
            val origin=coordinates.positionInRoot()
            if(origin.x.isFinite() && origin.y.isFinite()) report(CaptionChromeArea(part,
                SubtitleGeometry.Rect(floor(origin.x).toInt(),floor(origin.y).toInt(),
                    ceil(origin.x+coordinates.size.width).toInt(),ceil(origin.y+coordinates.size.height).toInt()),
                root.width,root.height))
        }
    }

@Composable
private fun Transport(state: PlayerOverlayState, actions: PlayerOverlayActions, canSeek: Boolean, compact: Boolean,
                      interact: () -> Unit, modifier: Modifier = Modifier) {
    val ru = state.russian
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (compact) 6.dp else 16.dp)) {
        PlayerIconButton(PlayerIcon.REWIND, ru.playerWord("Назад на 10 секунд", "Back 10 seconds"),
            "kadr_player_rewind", { interact(); actions.onSkip(-10_000L) }, enabled = canSeek, glass = true)
        PlayerIconButton(if (state.playWhenReady) PlayerIcon.PAUSE else PlayerIcon.PLAY,
            if (state.playWhenReady) ru.playerWord("Пауза", "Pause") else ru.playerWord("Воспроизвести", "Play"),
            "kadr_player_play_pause", { interact(); actions.onTogglePlay() }, enabled = state.canPlay,
            glass = true, primary = true, compact = compact)
        PlayerIconButton(PlayerIcon.FORWARD, ru.playerWord("Вперёд на 10 секунд", "Forward 10 seconds"),
            "kadr_player_forward", { interact(); actions.onSkip(10_000L) }, enabled = canSeek, glass = true)
    }
}

@Composable
internal fun PlayerTextChip(text: String, label: String, tag: String, onClick: () -> Unit, icon: PlayerIcon? = null) {
    Row(Modifier.heightIn(min = 48.dp).widthIn(min = 48.dp).clip(CircleShape)
        .then(if (LocalChromeInteractive.current) Modifier.clickable(onClick = onClick, role = Role.Button) else Modifier)
        .testTag(tag).semantics { contentDescription = label }
        .padding(horizontal = 2.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
        Row(Modifier.clip(CircleShape).background(PlayerGlass).padding(horizontal = 12.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) PlayerGlyph(icon, PlayerInk, Modifier.size(17.dp))
            Text(text, Modifier.clearAndSetSemantics {}, color = PlayerInk, style = MaterialTheme.typography.labelLarge,
                maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
