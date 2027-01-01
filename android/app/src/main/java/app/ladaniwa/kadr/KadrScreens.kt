package app.ladaniwa.kadr

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import app.ladaniwa.kadr.design.KadrFeatureCard
import app.ladaniwa.kadr.design.KadrPrimaryAction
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
internal fun KadrLibraryScreen(
    ru: Boolean,
    canPlayDemo: Boolean,
    canPick: Boolean,
    validating: Boolean,
    onPlayDemo: () -> Unit,
    onPickOrCancel: () -> Unit,
    modifier: Modifier = Modifier
) {
    ScreenPage(ru.copy("Медиатека", "Library"), "screen_library", modifier) {
        val files: @Composable () -> Unit = {
            InfoCard(ru.copy("Ваше видео", "Your video")) {
                Detail(ru.copy("Файл откроется без копирования и не появится в истории просмотров.",
                    "Your file opens without a copy and is not added to your viewing history."))
                OpenVideoAction(ru, canPick, validating, onPickOrCancel)
            }
        }
        val sample: @Composable () -> Unit = {
            KadrFeatureCard(
                eyebrow = ru.copy("В комплекте", "Included with Kadr"),
                title = ru.copy("За горизонт", "Beyond the horizon"),
                modifier = Modifier.fillMaxWidth(),
                supportingText = ru.copy("24 секунды · без звука и без интернета", "24 seconds · silent · works offline"),
                artwork = {
                    // Gradle packages the same 768 × 432 artwork used by the offline panel.
                    Image(
                        painter = painterResource(R.drawable.dusk),
                        contentDescription = null,
                        modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f),
                        contentScale = ContentScale.Fit
                    )
                },
                actions = {
                    KadrPrimaryAction(
                        label = ru.copy("Смотреть ролик", "Play sample"),
                        onClick = onPlayDemo,
                        enabled = canPlayDemo,
                        modifier = Modifier.heightIn(min = 48.dp).testTag("play_demo")
                    )
                }
            )
        }
        // Also collapse at large font scales: a wide but shallow landscape window may have
        // less usable text width than a phone in portrait. No fixed-height text containers.
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            if (maxWidth >= 640.dp && LocalDensity.current.fontScale <= 1.3f) {
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Box(Modifier.weight(1f)) { files() }
                    Box(Modifier.weight(1f)) { sample() }
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(16.dp)) { files(); sample() }
            }
        }
    }
}

@Composable
internal fun KadrSourcesScreen(
    ru: Boolean,
    canPick: Boolean,
    validating: Boolean,
    onPickOrCancel: () -> Unit,
    modifier: Modifier = Modifier
) {
    ScreenPage(ru.copy("Источники", "Sources"), "screen_sources", modifier) {
        InfoCard(ru.copy("Видео с устройства", "Video on this device")) {
            Detail(ru.copy("Кадр получает доступ только к выбранному файлу, а не ко всей галерее.",
                "Kadr gets access to the file you choose, not your entire gallery."))
            OpenVideoAction(ru, canPick, validating, onPickOrCancel)
        }
        InfoCard(ru.copy("Онлайн-источники", "Online sources")) {
            Detail(ru.copy("Сайты и ссылки на потоки пока не поддерживаются.",
                "Websites and stream links are not supported yet."))
        }
    }
}

@Composable
internal fun KadrTrafficScreen(ru: Boolean, modifier: Modifier = Modifier) {
    ScreenPage(ru.copy("Трафик", "Data usage"), "screen_traffic", modifier) {
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = MaterialTheme.shapes.extraLarge,
            color = MaterialTheme.colorScheme.surfaceContainerHigh
        ) {
            Column(Modifier.padding(24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(ru.copy("Нет данных", "No data"), modifier = Modifier.semantics { heading() },
                    style = MaterialTheme.typography.headlineSmall)
                Detail(ru.copy("В этой версии Кадр не измеряет расход трафика.",
                    "This version of Kadr does not measure data usage."))
            }
        }
        InfoCard(ru.copy("Просмотр без интернета", "Watching offline")) {
            Detail(ru.copy("Для встроенного ролика сеть не нужна. Чтобы смотреть своё видео без интернета, сначала сохраните его на устройство.",
                "The included sample needs no connection. To watch your own video offline, download it to your device first."))
        }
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

@Composable
internal fun KadrSettingsScreen(
    ru: Boolean,
    language: LanguagePreference,
    onLanguage: (LanguagePreference) -> Unit,
    modifier: Modifier = Modifier
) {
    ScreenPage(ru.copy("Настройки", "Settings"), "screen_settings", modifier) {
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
        InfoCard(ru.copy("Оформление", "Appearance")) {
            Detail(ru.copy("Светлая или тёмная тема зависит от настроек устройства. На Android 12 и новее Кадр также использует системные цвета.",
                "Kadr follows the device’s light or dark theme. On Android 12 and later it also uses the system colors."))
        }
        InfoCard(ru.copy("О приложении", "About")) {
            Text("Kadr · ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.bodyLarge)
            Detail(ru.copy("Локальный видеоплеер для Android.", "A local video player for Android."))
        }
    }
}
