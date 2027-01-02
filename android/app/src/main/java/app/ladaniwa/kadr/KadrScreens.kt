package app.ladaniwa.kadr

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import java.text.NumberFormat
import java.util.Locale
import app.ladaniwa.kadr.design.KadrPrimaryAction
import app.ladaniwa.kadr.design.KadrFeatureCard
import app.ladaniwa.kadr.design.KadrSectionTitle

// The shell owns playback, picker/validation, preference persistence and live status.
// These surfaces never receive a URI, document title, viewing history or transport session.
private fun Boolean.copy(ru: String, en: String) = if (this) ru else en

@Composable
private fun ScreenPage(
    title: String,
    tag: String,
    modifier: Modifier,
    body: @Composable ColumnScope.() -> Unit
) {
    Column(
        modifier = modifier.fillMaxSize().testTag(tag).verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Column(
            modifier = Modifier.widthIn(max = 880.dp).fillMaxWidth()
                .padding(horizontal = 20.dp, vertical = 20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            KadrSectionTitle(text = title)
            body()
        }
    }
}

@Composable
private fun GroupTitle(text: String) {
    Text(text, modifier = Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium)
}

@Composable
private fun Detail(text: String) {
    Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
private fun InfoCard(
    title: String,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit
) {
    OutlinedCard(modifier = modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            GroupTitle(title)
            content()
        }
    }
}

@Composable
private fun OpenVideoAction(ru: Boolean, canPick: Boolean, validating: Boolean, onPickOrCancel: () -> Unit) {
    KadrPrimaryAction(
        label = if (validating) ru.copy("Отменить проверку", "Cancel check")
            else ru.copy("Открыть видео", "Open video"),
        enabled = canPick,
        onClick = onPickOrCancel,
        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp).testTag("open_document")
    )
}

@Composable
internal fun KadrSourcesScreen(
    ru:Boolean,
    canPick:Boolean,
    validating:Boolean,
    canBrowse:Boolean,
    onPickOrCancel:()->Unit,
    onOpenBrowser:(String?)->Unit,
    modifier:Modifier=Modifier
) {
    ScreenPage(ru.copy("Источники", "Sources"), "screen_sources", modifier) {
        KadrFeatureCard(
            eyebrow=ru.copy("КАДР · В СЕТИ","KADR · ONLINE"),
            title=ru.copy("Смотреть онлайн","Watch online"),
            supportingText=ru.copy("Откройте сайт или HTTPS-ссылку. Совместимые видео MP4 и HLS можно смотреть в нативном плеере.",
                "Open a website or HTTPS link. Watch compatible MP4 and HLS video in the native player."),
            actions={
                KadrPrimaryAction(
                    label=ru.copy("Открыть сайт","Open website"),
                    enabled=canBrowse && !validating,onClick={onOpenBrowser(null)},
                    modifier=Modifier.fillMaxWidth().testTag("open_browser")
                )
            }
        )
        SavedSiteShelf(ru,canBrowse && !validating) { onOpenBrowser(it) }
        InfoCard(ru.copy("Видео с устройства", "Video on this device")) {
            Detail(ru.copy("Добавьте выбранный видеофайл в медиатеку. Доступные на устройстве файлы можно смотреть без интернета.",
                "Add a selected video file to your library. Files available on this device can be watched offline."))
            OpenVideoAction(ru,canPick,validating,onPickOrCancel)
        }
    }
}

@Composable
internal fun KadrTrafficScreen(ru: Boolean, stats: RemotePlaybackStats? = null, modifier: Modifier = Modifier) {
    ScreenPage(ru.copy("Трафик", "Data usage"), "screen_traffic", modifier) {
        InfoCard(ru.copy("Последний онлайн-просмотр", "Last online playback"),
            Modifier.testTag("online_playback_stats")) {
            if (stats == null) {
                Text(ru.copy("Нет данных", "No data"), style = MaterialTheme.typography.titleLarge)
                Detail(ru.copy("Они появятся после просмотра видео с сайта в плеере Кадра.",
                    "Play a video from a website in Kadr’s player to see its measurements."))
            } else {
                val numbers = NumberFormat.getNumberInstance(if (ru) Locale.forLanguageTag("ru") else Locale.ENGLISH)
                    .apply { maximumFractionDigits = 1 }
                fun duration(value: Long?): String = value?.takeIf { it >= 0 }?.let {
                    numbers.format(it / 1000.0) + ru.copy(" с", " s")
                } ?: ru.copy("Не измерено", "Not measured")
                Metric(ru.copy("Первый кадр", "First frame"), duration(stats.firstFrameMs))
                Metric(ru.copy("Начало воспроизведения", "Playback start"), duration(stats.firstPlaybackMs))
                Metric(ru.copy("Воспроизведено", "Time playing"), duration(stats.playingMs))
                Metric(ru.copy("Остановки из-за буферизации", "Buffering stalls"),
                    numbers.format(stats.stallCount) + " · " + duration(stats.stallMs))
                val bytes = stats.mediaBytes
                val amount = when {
                    bytes < 1024 -> numbers.format(bytes) + ru.copy(" Б", " B")
                    bytes < 1024L * 1024 -> numbers.format(bytes / 1024.0) + ru.copy(" КиБ", " KiB")
                    else -> numbers.format(bytes / (1024.0 * 1024)) + ru.copy(" МиБ", " MiB")
                }
                Metric(ru.copy("Принято плеером", "Received by the player"), amount)
            }
            Detail(ru.copy("Только медиаданные нативного плеера. Страницы браузера и общий трафик приложения не учитываются. История не сохраняется.",
                "Only native player media data is counted, not browser pages or total app traffic. No history is saved."))
        }
        InfoCard(ru.copy("Просмотр без интернета", "Watching offline")) {
            Detail(ru.copy("Для встроенного ролика сеть не нужна. Чтобы смотреть своё видео без интернета, сначала сохраните его на устройство.",
                "The included sample needs no connection. To watch your own video offline, download it to your device first."))
        }
    }
}

@Composable
private fun Metric(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(label, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
        Text(value, style = MaterialTheme.typography.titleSmall)
    }
}

@Composable
private fun Choice(label: String, selected: Boolean, tag: String, onSelect: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().testTag(tag)
            .selectable(selected = selected, role = Role.RadioButton, onClick = onSelect)
            .heightIn(min = 52.dp).padding(horizontal = 4.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // The row is the sole focus/action target, including its full label.
        RadioButton(selected = selected, onClick = null)
        Text(text = label, style = MaterialTheme.typography.bodyLarge)
    }
}

internal val LocalBrowserReturn=androidx.compose.runtime.compositionLocalOf<(() -> Unit)?> { null }

@Composable
internal fun KadrSettingsScreen(
    ru: Boolean,
    language: LanguagePreference,
    onLanguage: (LanguagePreference) -> Unit,
    theme: ThemePreference = ThemePreference.SYSTEM,
    onTheme: (ThemePreference) -> Unit = {},
    modifier: Modifier = Modifier
) {
    ScreenPage(ru.copy("Настройки", "Settings"), "screen_settings", modifier) {
        LocalBrowserReturn.current?.let { resume ->
            FilledTonalButton(onClick=resume,modifier=Modifier.testTag("return_browser")) {
                Text(ru.copy("Вернуться в браузер", "Return to browser"))
            }
        }
        InfoCard(ru.copy("Язык интерфейса", "App language")) {
            Column(Modifier.fillMaxWidth().selectableGroup()) {
                LanguagePreference.entries.forEach { option ->
                    val label = when (option) {
                        LanguagePreference.SYSTEM -> ru.copy("Как в системе", "System default")
                        LanguagePreference.RU -> "Русский"
                        LanguagePreference.EN -> "English"
                    }
                    Choice(label, option == language, "lang_${option.wire}") {
                        if (option != language) onLanguage(option)
                    }
                }
            }
        }
        KadrBrowserFilterSetting(ru)
        KadrThemeSetting(ru,theme,onTheme)
        InfoCard(ru.copy("О приложении", "About")) {
            Text("Kadr · ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.bodyLarge)
            Detail(ru.copy("Видеоплеер для файлов и видео с сайтов.", "A player for local files and videos from websites."))
        }
    }
}
