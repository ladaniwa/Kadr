@file:OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)

package app.ladaniwa.kadr

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlin.math.roundToInt

/**
 * A real modal window keeps TalkBack and Back out of the movie while choices are being made.
 * Bottom sheet in portrait, right-hand rail in landscape. Only the list scrolls.
 */
@Composable
internal fun KadrPlayerMenu(type: PlayerMenu, state: PlayerOverlayState, actions: PlayerOverlayActions, dismiss: () -> Unit) {
    val currentDismiss by rememberUpdatedState(dismiss)
    val ru = state.russian
    val title = when (type) {
        PlayerMenu.SPEED -> ru.playerWord("Скорость", "Playback speed")
        PlayerMenu.TRACKS -> ru.playerWord("Звук и субтитры", "Audio and subtitles")
        PlayerMenu.MORE -> ru.playerWord("Параметры видео", "Playback options")
    }
    Dialog(onDismissRequest = dismiss, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        BoxWithConstraints(Modifier.fillMaxSize().semantics { testTagsAsResourceId = true }) {
            val rail = maxWidth > maxHeight && maxWidth >= 500.dp
            Box(Modifier.matchParentSize().background(Color.Black.copy(alpha = .25f))
                .pointerInput(Unit) { detectTapGestures(onTap = { currentDismiss() }) })
            BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding()) {
                val shape = if (rail) RoundedCornerShape(topStart = 26.dp, bottomStart = 26.dp)
                    else RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp)
                val frame = if (rail) Modifier.align(Alignment.CenterEnd).widthIn(max = 420.dp)
                    .fillMaxWidth(.83f).fillMaxHeight()
                    else Modifier.align(Alignment.BottomCenter).widthIn(max = 560.dp).fillMaxWidth()
                        .heightIn(max = (maxHeight - 8.dp).coerceAtLeast(0.dp))
                Surface(modifier = frame.testTag("kadr_player_menu").semantics { paneTitle = title },
                    shape = shape, color = Color(0xFF202025), contentColor = PlayerInk) {
                    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                        Row(Modifier.fillMaxWidth().heightIn(min = 68.dp).padding(start = 8.dp),
                            verticalAlignment = Alignment.CenterVertically) {
                            Text(title, Modifier.weight(1f).semantics { heading() }, color = PlayerInk,
                                style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold)
                            PlayerIconButton(PlayerIcon.CLOSE, ru.playerWord("Закрыть меню", "Close menu"), "kadr_player_menu_close", dismiss)
                        }
                        Box(Modifier.fillMaxWidth().height(1.dp).background(PlayerInk.copy(alpha = .13f)))
                        Column(Modifier.weight(1f, fill = false).fillMaxWidth().verticalScroll(rememberScrollState())
                            .padding(top = 6.dp, bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            when (type) {
                                PlayerMenu.SPEED -> Column(Modifier.fillMaxWidth().selectableGroup()) {
                                    PlayerSpeed.choices.forEach { value ->
                                        val style = if (value == 1f) ru.playerWord("Обычная", "Normal") else null
                                        PlayerOption(speedLabel(value, ru), style, value == state.speed, true,
                                            "kadr_player_speed_${(value * 100).roundToInt()}") { actions.onSpeed(value); dismiss() }
                                    }
                                }
                                PlayerMenu.TRACKS -> {
                                    TrackSection(ru.playerWord("Звуковые дорожки", "Audio tracks"), "audio", state.tracks.audio, actions.onTrack)
                                    TrackSection(ru.playerWord("Субтитры", "Subtitles"), "subtitles", state.tracks.subtitles, actions.onTrack)
                                    // A single-rendition local file is never labelled as having a quality selector.
                                    TrackSection(ru.playerWord("Качество", "Quality"), "quality", state.tracks.quality, actions.onTrack)
                                    if (state.tracks.audio.isEmpty() && state.tracks.subtitles.isEmpty() && state.tracks.quality.isEmpty()) {
                                        Text(ru.playerWord("Для этого видео нет доступных вариантов.", "No track choices are available for this video."),
                                            Modifier.padding(horizontal = 8.dp, vertical = 16.dp), color = PlayerMuted,
                                            style = MaterialTheme.typography.bodyMedium)
                                    } else if (state.tracks.subtitles.isEmpty()) {
                                        Text(ru.playerWord("Нет доступных субтитров", "No subtitles available"),
                                            Modifier.padding(horizontal = 8.dp, vertical = 12.dp),
                                            color = PlayerMuted, style = MaterialTheme.typography.bodyMedium)
                                    }
                                }
                                PlayerMenu.MORE -> {
                                    ActionRow(if (state.crop) PlayerIcon.FIT else PlayerIcon.CROP,
                                        if (state.crop) ru.playerWord("Вписать видео", "Fit video") else ru.playerWord("Заполнить экран", "Fill screen"),
                                        if (state.crop) ru.playerWord("Показать кадр целиком", "Show the entire frame")
                                        else ru.playerWord("Обрезать края без растяжения", "Crop the edges without stretching"),
                                        "kadr_player_fit") { actions.onFit(!state.crop); dismiss() }
                                    ActionRow(PlayerIcon.LOCK, ru.playerWord("Блокировка экрана", "Lock screen"),
                                        ru.playerWord("Отключить случайные касания", "Prevent accidental touches"), "kadr_player_lock") {
                                        actions.onLock(true); dismiss()
                                    }
                                    if (state.canPip) ActionRow(PlayerIcon.PIP, ru.playerWord("Картинка в картинке", "Picture-in-picture"),
                                        ru.playerWord("Смотреть в отдельном окне", "Continue in a floating window"), "kadr_player_pip") {
                                        dismiss(); actions.onPip()
                                    }
                                    state.brightness?.takeIf { it.isFinite() }?.let {
                                        LevelRow(ru.playerWord("Яркость окна", "Window brightness"), it, "kadr_player_brightness", actions.onBrightness)
                                    }
                                    state.volume?.takeIf { it.isFinite() }?.let {
                                        LevelRow(ru.playerWord("Громкость мультимедиа", "Media volume"), it, "kadr_player_volume", actions.onVolume)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TrackSection(title: String, slug: String, rows: List<PlayerTrackChoice>, choose: (String) -> Unit) {
    if (rows.isEmpty()) return
    Column(Modifier.fillMaxWidth().selectableGroup()) {
        Text(title, Modifier.fillMaxWidth().testTag("kadr_player_$slug")
            .semantics { heading() }.padding(start = 8.dp, end = 8.dp, top = 14.dp, bottom = 6.dp),
            color = PlayerAmber, style = MaterialTheme.typography.labelLarge)
        rows.forEachIndexed { i, row ->
            PlayerOption(row.label, row.detail, row.selected, row.enabled, "kadr_player_${slug}_$i") { choose(row.id) }
        }
    }
}

@Composable
private fun PlayerOption(label: String, detail: String?, selected: Boolean, enabled: Boolean, tag: String, choose: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 50.dp).clip(RoundedCornerShape(12.dp))
        .background(if (selected) PlayerAmber.copy(alpha = .11f) else Color.Transparent)
        .selectable(selected = selected, enabled = enabled, role = Role.RadioButton, onClick = choose)
        .testTag(tag).padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f)) {
            Text(label, color = if (!enabled) PlayerMuted else PlayerInk, style = MaterialTheme.typography.bodyLarge,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal)
            if (!detail.isNullOrBlank()) Text(detail, color = PlayerMuted, style = MaterialTheme.typography.bodySmall)
        }
        if (selected) PlayerGlyph(PlayerIcon.CHECK, PlayerAmber, Modifier.size(23.dp))
    }
}

@Composable
private fun ActionRow(icon: PlayerIcon, label: String, detail: String, tag: String, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 58.dp).clip(RoundedCornerShape(12.dp))
        .clickable(role = Role.Button, onClick = onClick).testTag(tag).padding(horizontal = 8.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        Box(Modifier.size(36.dp).clip(CircleShape).background(PlayerInk.copy(alpha = .08f)), contentAlignment = Alignment.Center) {
            PlayerGlyph(icon, PlayerInk, Modifier.size(21.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(label, color = PlayerInk, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
            Text(detail, color = PlayerMuted, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun LevelRow(label: String, raw: Float, tag: String, change: (Float) -> Unit) {
    val value = raw.coerceIn(0f, 1f)
    val percent = "${(value * 100).roundToInt()}%"
    Column(Modifier.fillMaxWidth().padding(horizontal = 9.dp, vertical = 3.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(label, Modifier.weight(1f), color = PlayerInk, style = MaterialTheme.typography.bodyMedium)
            Text(percent, color = PlayerMuted, style = MaterialTheme.typography.labelLarge)
        }
        Slider(value = value, onValueChange = change, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
            .testTag(tag).semantics { contentDescription = label; stateDescription = percent },
            colors = SliderDefaults.colors(thumbColor = PlayerAmber, activeTrackColor = PlayerAmber,
                inactiveTrackColor = PlayerInk.copy(alpha = .3f)))
    }
}
