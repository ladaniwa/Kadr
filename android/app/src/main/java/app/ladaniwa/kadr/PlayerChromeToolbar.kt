package app.ladaniwa.kadr

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

/** A short window sheds the title first. Portrait gets a real second row, not a more-menu maze. */
@Composable
internal fun PlayerChromeToolbar(state: PlayerOverlayState, actions: PlayerOverlayActions,
    widthDp: Float, heightDp: Float, back: () -> Unit, show: () -> Unit, open: (PlayerMenu) -> Unit,
    modifier: Modifier = Modifier) {
    val ru = state.russian
    val quality = state.tracks.quality.count { it.enabled } >= 2
    val quick = 1 + (if (state.canSpeed) 1 else 0) + (if (quality) 1 else 0) + (if (state.canPip) 1 else 0)
    val split = PlayerChromeLayout.splitHeader(widthDp, heightDp, quick)
    val title = split || PlayerChromeLayout.showInlineTitle(widthDp, quick)
    val quickActions: @Composable () -> Unit = {
        PlayerIconButton(PlayerIcon.TRACKS, ru.playerWord("Звук и субтитры", "Audio and subtitles"),
            "kadr_player_tracks", { open(PlayerMenu.TRACKS) })
        if (state.canSpeed) PlayerIconButton(PlayerIcon.SPEED,
            ru.playerWord("Скорость воспроизведения", "Playback speed") + ": " + speedLabel(state.speed, ru),
            "kadr_player_speed", { open(PlayerMenu.SPEED) })
        if (quality) PlayerIconButton(PlayerIcon.QUALITY, ru.playerWord("Качество видео", "Video quality"),
            "kadr_player_quality_button", { open(PlayerMenu.QUALITY) })
        if (state.canPip) PlayerIconButton(PlayerIcon.PIP, ru.playerWord("Картинка в картинке", "Picture-in-picture"),
            "kadr_player_pip", { show(); actions.onPip() })
    }
    Column(modifier.fillMaxWidth().testTag("kadr_player_toolbar")) {
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
            PlayerIconButton(PlayerIcon.BACK, ru.playerWord("Назад", "Back"), "kadr_player_back", back)
            if (title) Text(state.title, Modifier.weight(1f).padding(horizontal = 4.dp),
                color = PlayerInk, style = MaterialTheme.typography.titleMedium,
                maxLines = 1, overflow = TextOverflow.Ellipsis)
            else Spacer(Modifier.weight(1f))
            if (!split) quickActions()
            PlayerIconButton(if (state.fullscreen) PlayerIcon.EXIT_FULLSCREEN else PlayerIcon.FULLSCREEN,
                if (state.fullscreen) ru.playerWord("Выйти из полноэкранного режима", "Exit fullscreen")
                else ru.playerWord("Во весь экран в горизонтальном режиме", "Fullscreen in landscape"),
                "kadr_player_fullscreen", { show(); actions.onFullscreen() })
            PlayerIconButton(PlayerIcon.MORE, ru.playerWord("Ещё", "More options"),
                "kadr_player_more", { open(PlayerMenu.MORE) })
        }
        if (split) {
            // On unusually narrow freeform windows preserve touch targets and keyboard access.
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
                Row(Modifier.horizontalScroll(rememberScrollState()),
                    verticalAlignment = Alignment.CenterVertically) { quickActions() }
            }
        }
    }
}
