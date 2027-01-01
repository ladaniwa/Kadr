package app.ladaniwa.kadr

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private fun Boolean.siteWord(ru:String, en:String) = if(this) ru else en

/** The only durable values are explicitly added root HTTPS origins, never a visit or observed URL. */
@Composable
internal fun SavedSiteShelf(ru: Boolean, canBrowse: Boolean, onBrowse: (String) -> Unit) {
    val context = LocalContext.current.applicationContext
    val store = remember(context) { SavedSiteOrigins(context.noBackupFilesDir) }
    val scope = rememberCoroutineScope()
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    var shelf by remember(store) { mutableStateOf<SavedSiteOrigins.Shelf?>(null) }
    var address by remember { mutableStateOf("") } // never save an unvalidated or unfinished address
    var adding by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(store) { shelf = withContext(Dispatchers.IO) { store.read() } }

    fun save() {
        if (busy || shelf?.writable != true) return
        // Save/Done is an explicit commit, not incremental validation while typing.
        // End editing so the IME cannot cover the validation message on a short screen.
        focus.clearFocus()
        keyboard?.hide()
        val site = SavedSiteOrigins.canonical(address)
        if (site == null) {
            error=ru.siteWord("Введите только домен или корневой HTTPS-адрес, без пути и параметров.",
                "Use a hostname or root HTTPS address, without a path or query.")
            return
        }
        if (shelf?.origins?.contains(site)==true) {
            adding=false; address=""; error=null
            return
        }
        busy=true; error=null
        scope.launch {
            val (success,updated)=withContext(Dispatchers.IO) { store.add(site) to store.read() }
            shelf=updated; busy=false
            if (success) { adding=false; address="" }
            else error=ru.siteWord("Не удалось сохранить сайт.", "Could not save this site.")
        }
    }

    fun remove(site:String) {
        if (busy || shelf?.writable != true) return
        busy=true; error=null
        scope.launch {
            val (success,updated)=withContext(Dispatchers.IO) { store.remove(site) to store.read() }
            shelf=updated; busy=false
            if(!success) error=ru.siteWord("Не удалось удалить сайт.", "Could not remove this site.")
        }
    }

    Column(Modifier.fillMaxWidth().testTag("saved_sites"), verticalArrangement=Arrangement.spacedBy(10.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment=Alignment.CenterVertically) {
            Text(ru.siteWord("Сохранённые сайты","Saved sites"),
                Modifier.weight(1f).semantics { heading() }, style=MaterialTheme.typography.headlineSmall)
            // No network request, and no permission grant. Add only an inert bookmark.
            if (shelf?.writable==true && shelf!!.origins.size<SavedSiteOrigins.LIMIT && !adding)
                TextButton(onClick={ adding=true; error=null }, enabled=!busy,
                    modifier=Modifier.heightIn(min=48.dp).testTag("saved_site_new")) {
                    Text(ru.siteWord("+ Добавить","+ Add"))
                }
        }
        if (shelf?.writable==true && shelf!!.origins.size==SavedSiteOrigins.LIMIT) {
            Text(ru.siteWord("Сохранено 24 из 24. Удалите сайт, чтобы добавить другой.",
                "24 of 24 saved. Remove a site to add another."),
                style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (adding && shelf?.writable==true) {
            OutlinedCard(Modifier.fillMaxWidth()) {
                Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                    Text(ru.siteWord("Добавить сайт","Add a site"),style=MaterialTheme.typography.titleMedium)
                    OutlinedTextField(
                        value=address,onValueChange={ if(it.length<=1024){address=it;error=null} },
                        singleLine=true, enabled=!busy, isError=error!=null, label={Text(ru.siteWord("Домен сайта","Website hostname"))},
                        placeholder={Text("example.org")},
                        supportingText={Text(ru.siteWord("Сохраняется только адрес главной страницы.",
                            "Only the root website address is saved."))},
                        keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Uri, imeAction=ImeAction.Done,
                            autoCorrectEnabled=false),
                        keyboardActions=KeyboardActions(onDone={save()}),
                        modifier=Modifier.fillMaxWidth().testTag("saved_site_address"))
                    error?.let { SiteError(it) }
                    KadrSaveButton(ru.siteWord("Сохранить сайт","Save site"), !busy && address.isNotBlank(), ::save)
                    TextButton(onClick={address="";adding=false;error=null},enabled=!busy,
                        modifier=Modifier.heightIn(min=48.dp)) { Text(ru.siteWord("Отмена","Cancel")) }
                }
            }
        }
        when {
            shelf==null -> Row(Modifier.fillMaxWidth().padding(8.dp),verticalAlignment=Alignment.CenterVertically,
                horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                CircularProgressIndicator(Modifier.size(22.dp))
                Text(ru.siteWord("Загрузка…","Loading…"), Modifier.semantics { liveRegion=LiveRegionMode.Polite })
            }
            shelf?.writable!=true -> Surface(shape=MaterialTheme.shapes.medium,color=MaterialTheme.colorScheme.errorContainer) {
                Text(ru.siteWord("Список сайтов недоступен. Старые данные не изменены.",
                    "The saved list is unavailable. Existing data has not been changed."),
                    Modifier.fillMaxWidth().padding(16.dp).semantics { liveRegion=LiveRegionMode.Polite })
            }
            shelf!!.origins.isEmpty() -> Surface(shape=MaterialTheme.shapes.large,color=MaterialTheme.colorScheme.surfaceContainerLow) {
                Text(ru.siteWord("Пока нет сайтов. Добавьте адрес любимого источника, чтобы открывать его одним нажатием.",
                    "No sites yet. Add a favourite website to open it with a tap."),
                    Modifier.fillMaxWidth().padding(18.dp),style=MaterialTheme.typography.bodyMedium)
            }
            else -> shelf!!.origins.forEachIndexed { index,site ->
                key(site) {
                    val name=site.removePrefix("https://").removeSuffix("/")
                    Surface(shape=MaterialTheme.shapes.medium,color=MaterialTheme.colorScheme.surfaceContainer) {
                        Row(Modifier.fillMaxWidth().padding(horizontal=8.dp,vertical=4.dp),
                            verticalAlignment=Alignment.CenterVertically) {
                            TextButton(onClick={onBrowse(site)},enabled=canBrowse && !busy,
                                modifier=Modifier.weight(1f).heightIn(min=56.dp).testTag("saved_site_open_$index")) {
                                Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(2.dp)) {
                                    Text(name,style=MaterialTheme.typography.titleMedium)
                                    Text(ru.siteWord("Открыть сайт","Open website"),style=MaterialTheme.typography.bodySmall)
                                }
                            }
                            IconButton(onClick={remove(site)},enabled=!busy,
                                modifier=Modifier.size(48.dp).testTag("saved_site_remove_$index")
                                    .semantics { contentDescription=ru.siteWord("Удалить сохранённый сайт $name","Remove saved site $name") }) {
                                val ink=LocalContentColor.current
                                Canvas(Modifier.size(22.dp)) {
                                    val edge=4.dp.toPx()
                                    val left=edge; val right=size.width-edge
                                    val top=edge; val bottom=size.height-edge
                                    drawLine(ink,Offset(left,top),Offset(right,bottom),2.dp.toPx(),StrokeCap.Round)
                                    drawLine(ink,Offset(left,bottom),Offset(right,top),2.dp.toPx(),StrokeCap.Round)
                                }
                            }
                        }
                    }
                }
            }
        }
        if (!adding) error?.let { SiteError(it) }
    }
}

@Composable
private fun SiteError(message:String) {
    val reveal=remember { BringIntoViewRequester() }
    Text(message,Modifier.fillMaxWidth().bringIntoViewRequester(reveal).testTag("saved_site_error")
        .semantics { liveRegion=LiveRegionMode.Polite },color=MaterialTheme.colorScheme.error)
    // The Save button may have been scrolled into view with a keyboard open.
    // Wait for the new text to participate in layout, then reveal its complete bounds.
    LaunchedEffect(message) {
        withFrameNanos { }
        reveal.bringIntoView()
    }
}

@Composable
private fun KadrSaveButton(label:String,enabled:Boolean,save:()->Unit) {
    Button(onClick=save,enabled=enabled,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)
        .testTag("saved_site_add")) { Text(label) }
}
