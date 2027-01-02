package app.ladaniwa.kadr

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/** Explicit appearance selection. No illustration assets or playback/session effects. */
@Composable
internal fun KadrThemeSetting(ru:Boolean,theme:ThemePreference,onTheme:(ThemePreference)->Unit,enabled:Boolean=true) {
    OutlinedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(20.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
            Text(if(ru) "Оформление" else "Appearance",Modifier.semantics { heading() },
                style=MaterialTheme.typography.titleMedium)
            Column(Modifier.fillMaxWidth().selectableGroup()) {
                ThemePreference.entries.forEach { option ->
                    val label=when(option) {
                        ThemePreference.SYSTEM -> if(ru) "Как в системе" else "System default"
                        ThemePreference.LIGHT -> if(ru) "Светлая" else "Light"
                        ThemePreference.DARK -> if(ru) "Тёмная" else "Dark"
                    }
                    Row(Modifier.fillMaxWidth().testTag("theme_${option.wire}")
                        .selectable(selected=theme==option, enabled=enabled, role=Role.RadioButton,onClick={
                            if(theme!=option && enabled) onTheme(option)
                        }).heightIn(min=52.dp).padding(horizontal=4.dp,vertical=8.dp),
                        verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                        RadioButton(selected=theme==option,onClick=null,enabled=enabled)
                        Text(label,style=MaterialTheme.typography.bodyLarge)
                    }
                }
            }
            Text(if(ru) "Эта тема используется в Кадре и его браузере. На Android 12 и новее цвета также подстраиваются под обои устройства."
                else "Applies to Kadr and its browser. On Android 12 and later colors also adapt to the device’s wallpaper.",
                style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
