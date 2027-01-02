package app.ladaniwa.kadr

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
internal fun KadrBrowserFilterSetting(ru: Boolean) {
    val app = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    var enabled by remember(app) { mutableStateOf<Boolean?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf(false) }
    LaunchedEffect(app) {
        enabled = withContext(Dispatchers.IO) { BrowserAdPreference.enabled(app) }
    }
    OutlinedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(if (ru) "Браузер" else "Browser", Modifier.semantics { heading() },
                style = MaterialTheme.typography.titleMedium)
            Row(
                Modifier.fillMaxWidth().heightIn(min = 52.dp).testTag("browser_ad_filter")
                    .toggleable(value = enabled == true, enabled = enabled != null && !busy,
                        role = Role.Switch, onValueChange = { value ->
                            if (enabled != null && !busy) {
                                busy = true
                                error = false
                                scope.launch {
                                    val saved = withContext(Dispatchers.IO) {
                                        BrowserAdPreference.setEnabled(app, value)
                                    }
                                    enabled = if (saved) value else withContext(Dispatchers.IO) {
                                        BrowserAdPreference.enabled(app)
                                    }
                                    error = !saved
                                    busy = false
                                }
                            }
                        }),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(if (ru) "Блокировать навязчивую рекламу" else "Block intrusive ads",
                    Modifier.weight(1f), style = MaterialTheme.typography.bodyLarge)
                Switch(checked = enabled == true, onCheckedChange = null, enabled = enabled != null && !busy)
            }
            Text(if (ru) "При следующем открытии браузера фильтр заблокирует запросы к известным сторонним рекламным узлам. Реклама с самого сайта или из видеопотока может остаться. Настройка не меняет работу плеера."
                else "The next time you open the browser, the filter blocks requests to known third-party ad hosts. Ads from the site itself or inside its video stream may remain. This does not change playback in the native player.",
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (error) Text(if (ru) "Не удалось сохранить настройку." else "Couldn't save this setting.",
                Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
        }
    }
}
