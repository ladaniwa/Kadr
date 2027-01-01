package app.ladaniwa.kadr

import android.graphics.BitmapFactory
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.ladaniwa.kadr.design.KadrSectionTitle
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private fun Boolean.word(ru: String, en: String) = if (this) ru else en
private enum class LibraryDialog { RENAME, REMOVE }

/** The host owns every mutation and the picker. Composables only send explicit, item-scoped intents. */
@Composable
internal fun KadrLibraryScreen(
    ru: Boolean,
    canPlayDemo: Boolean,
    canPick: Boolean,
    validating: Boolean,
    onPlayDemo: () -> Unit,
    onPickOrCancel: () -> Unit,
    modifier: Modifier = Modifier,
    rows: List<LibraryRowUi> = emptyList(),
    onPlayFile: (String) -> Unit = {},
    onFavorite: (String, Boolean) -> Unit = { _, _ -> },
    onRename: (String, String) -> Unit = { _, _ -> },
    onRemove: (String) -> Unit = {},
    catalogDamaged: Boolean = false,
    canPlayFiles: Boolean = canPlayDemo && !validating,
    catalogLoading: Boolean = false
) {
    var filter by rememberSaveable { mutableStateOf(LibraryFilter.ALL) }
    // Do not put user filenames, rename drafts or file paths in the Activity saved-state bundle.
    var dialog by remember { mutableStateOf<Pair<String, LibraryDialog>?>(null) }
    val visible = remember(rows, filter, catalogLoading) { if (catalogLoading) emptyList() else filter.select(rows) }
    val canEdit = !catalogDamaged && !catalogLoading && !validating
    val state = rememberLazyListState()

    Box(modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        LazyColumn(
            modifier = Modifier.widthIn(max = 880.dp).fillMaxWidth().fillMaxHeight().testTag("screen_library"),
            state = state,
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item(key = "library_header") {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    KadrSectionTitle(ru.word("Медиатека", "Library"))
                    Text(ru.word("Видео на устройстве","Videos on your device"),
                        style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                    if (catalogDamaged) {
                        Surface(shape = MaterialTheme.shapes.medium, color = MaterialTheme.colorScheme.errorContainer) {
                            Text(ru.word("Не удалось прочитать медиатеку. Ваши видеофайлы не изменены.",
                                "The library couldn’t be read. Your video files haven’t been changed."),
                                Modifier.fillMaxWidth().testTag("library_damaged")
                                    .semantics { liveRegion = LiveRegionMode.Polite }.padding(16.dp),
                                style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    if (catalogLoading) {
                        Row(Modifier.fillMaxWidth().testTag("library_loading").semantics { liveRegion = LiveRegionMode.Polite }
                            .padding(vertical = 16.dp), verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            CircularProgressIndicator(Modifier.size(22.dp))
                            Text(ru.word("Загружаем медиатеку…", "Loading library…"), style = MaterialTheme.typography.bodyMedium)
                        }
                        return@Column
                    }
                    LibraryHeader(ru, hasRows = rows.isNotEmpty() || catalogDamaged, canPick = canPick && (!catalogDamaged || validating),
                        validating = validating, onPick = onPickOrCancel)
                    FilterBar(ru, filter) {
                        if (filter != it) {
                            state.requestScrollToItem(0)
                            filter = it
                        }
                    }
                    if (visible.isEmpty() && !catalogDamaged) EmptyShelf(ru, filter)
                    // Keep the single empty-screen sample and its action in the composed header:
                    // keyboard, TalkBack and UI automation can scroll to it on short screens.
                    if (visible.isEmpty() && filter == LibraryFilter.ALL) Sample(ru, canPlayDemo, onPlayDemo)
                }
            }
            items(visible, key = { "item:${it.id}" }, contentType = { "video" }) { item ->
                LibraryCard(ru, item, canPlayFiles && !catalogDamaged, canEdit, onPlayFile, onFavorite,
                    onEdit = { dialog = item.id to it })
            }
            if (visible.isNotEmpty() && filter == LibraryFilter.ALL) {
                item(key = "sample") { Sample(ru, canPlayDemo, onPlayDemo) }
            }
        }
    }

    dialog?.let { (id, action) ->
        val row = rows.firstOrNull { it.id == id }
        if (row != null && canEdit) {
            key(id, action) {
                LibraryEditDialog(ru, row, action, dismiss = { dialog = null },
                    rename = { name -> dialog = null; onRename(id, name) },
                    remove = { dialog = null; onRemove(id) })
            }
        } else {
            LaunchedEffect(id, action) { dialog = null }
        }
    }
}

@Composable
private fun LibraryHeader(ru: Boolean, hasRows: Boolean, canPick: Boolean, validating: Boolean, onPick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    Surface(
        color = colors.primaryContainer, contentColor = colors.onPrimaryContainer,
        shape = RoundedCornerShape(topStart = 26.dp, topEnd = 10.dp, bottomStart = 26.dp, bottomEnd = 26.dp)
    ) {
        BoxWithConstraints(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 14.dp)) {
            val copy: @Composable () -> Unit = {
                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(ru.word("Личная коллекция", "Personal collection"), style = MaterialTheme.typography.labelLarge)
                    Text(if (hasRows) ru.word("Ваши видео", "Your videos") else ru.word("Первое видео", "Your first video"),
                        modifier = Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineSmall)
                }
            }
            val add: @Composable () -> Unit = {
                Button(onClick = onPick, enabled = canPick,
                    modifier = Modifier.heightIn(min = 48.dp).testTag("open_document")) {
                    if (!validating) {
                        LibraryMark(Mark.ADD)
                        Spacer(Modifier.width(8.dp))
                    }
                    Text(if (validating) ru.word("Отменить проверку", "Cancel check")
                        else ru.word("Добавить видео", "Add video"))
                }
            }
            if (maxWidth >= 380.dp && LocalDensity.current.fontScale <= 1.35f) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(Modifier.weight(1f)) { copy() }; add()
                }
            } else Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { copy(); add() }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FilterBar(ru: Boolean, active: LibraryFilter, select: (LibraryFilter) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        LibraryFilter.entries.forEach { choice ->
            FilterChip(selected = choice == active, onClick = { select(choice) },
                modifier = Modifier.heightIn(min = 48.dp).testTag(choice.tag),
                label = { Text(if (ru) choice.ru else choice.en) })
        }
    }
}

@Composable
private fun EmptyShelf(ru: Boolean, filter: LibraryFilter) {
    val (title, body) = when (filter) {
        LibraryFilter.ALL -> ru.word("Здесь пока нет видео", "No videos yet") to ru.word(
            "Выберите видео в приложении «Файлы». Кадр запомнит, где вы остановились.",
            "Choose a video in the system picker. Kadr will remember where you left off.")
        LibraryFilter.HISTORY -> ru.word("История пуста", "No viewing history yet") to ru.word(
            "Здесь появятся видео из медиатеки, которые вы смотрели.", "Videos you watch from your library will appear here.")
        LibraryFilter.FAVORITES -> ru.word("Избранных видео пока нет", "No favorites yet") to ru.word(
            "Нажмите звезду рядом с видео, чтобы добавить его сюда.", "Tap the star beside a video to add it here.")
    }
    Column(Modifier.fillMaxWidth().testTag("library_empty").padding(horizontal = 4.dp, vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium)
        Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun Sample(ru: Boolean, enabled: Boolean, play: () -> Unit) {
    OutlinedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Image(painterResource(R.drawable.dusk), contentDescription = null,
                    modifier = Modifier.width(78.dp).aspectRatio(16f / 9f).clip(MaterialTheme.shapes.small),
                    contentScale = ContentScale.Crop)
                Column(Modifier.weight(1f)) {
                    Text(ru.word("В комплекте · 0:24", "Included sample · 0:24"),
                        color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelMedium)
                    Text(ru.word("За горизонт", "Beyond the horizon"), style = MaterialTheme.typography.titleMedium)
                }
            }
            TextButton(onClick = play, enabled = enabled, modifier = Modifier.heightIn(min = 48.dp).testTag("play_demo")) {
                Text(ru.word("Смотреть ролик", "Play sample"))
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LibraryCard(
    ru: Boolean, item: LibraryRowUi, canPlay: Boolean, canEdit: Boolean,
    play: (String) -> Unit, favorite: (String, Boolean) -> Unit, onEdit: (LibraryDialog) -> Unit
) {
    val label = item.label(ru)
    var menu by remember(item.id) { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme
    Surface(Modifier.fillMaxWidth().testTag("library_row_${item.id}"),
        color = c.surfaceContainerLow, shape = MaterialTheme.shapes.large) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            BoxWithConstraints(Modifier.fillMaxWidth()) {
                val compact = maxWidth < 250.dp || LocalDensity.current.fontScale > 1.5f
                val previewWidth = if (maxWidth >= 500.dp) 148.dp else 88.dp
                val info: @Composable () -> Unit = {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(label, style = MaterialTheme.typography.titleLarge,
                            maxLines = 3, overflow = TextOverflow.Ellipsis)
                        if (item.filename.isNotBlank() && item.filename != label) {
                            Text(item.filename, Modifier.testTag("library_filename_${item.id}"), maxLines = 2,
                                overflow = TextOverflow.Ellipsis, color = c.onSurfaceVariant,
                                style = MaterialTheme.typography.labelMedium)
                        }
                        val elapsed = libraryClock(if (item.durationMs > 0)
                            item.positionMs.coerceAtMost(item.durationMs) else item.positionMs)
                        val duration = libraryClock(item.durationMs)
                        val timeLabel = when {
                            item.positionMs > 0 && item.durationMs > 0 -> "$elapsed / $duration"
                            item.durationMs > 0 -> duration
                            item.positionMs > 0 -> ru.word("Позиция: $elapsed", "Position: $elapsed")
                            else -> ru.word("Длительность неизвестна", "Duration unknown")
                        }
                        Text(timeLabel, color = c.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
                        item.fraction?.let { fraction ->
                            LinearProgressIndicator(progress = { fraction },
                                modifier = Modifier.fillMaxWidth().testTag("library_progress_${item.id}"))
                        }
                    }
                }
                if (compact) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        LibraryPreview(item.thumbnailPath, item.id, Modifier.widthIn(max = 220.dp).fillMaxWidth()); info()
                    }
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        LibraryPreview(item.thumbnailPath, item.id, Modifier.width(previewWidth))
                        Box(Modifier.weight(1f)) { info() }
                    }
                }
            }
            val unavailable = when (item.availability) {
                LibraryAvailability.AVAILABLE -> null
                LibraryAvailability.MISSING -> "library_missing_" to ru.word("Файл недоступен", "File unavailable")
                LibraryAvailability.UNREADABLE -> "library_unreadable_" to ru.word("Не удалось прочитать видео", "Unreadable video")
            }
            unavailable?.let { (prefix, text) ->
                Text(text, Modifier.testTag(prefix + item.id), style = MaterialTheme.typography.labelLarge, color = c.error)
            }
            // Flow rather than a single forced row: controls keep 48dp targets at large text sizes.
            FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                FilledTonalButton(onClick = { play(item.id) }, enabled = canPlay && unavailable == null,
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                    modifier = Modifier.heightIn(min = 48.dp).testTag("library_play_${item.id}")
                        .semantics { contentDescription = if (item.canResume) ru.word("Продолжить: $label", "Resume: $label")
                            else ru.word("Смотреть: $label", "Play: $label") }) {
                    LibraryMark(Mark.PLAY)
                    Spacer(Modifier.width(6.dp))
                    Text(if (item.canResume) ru.word("Продолжить", "Resume") else ru.word("Смотреть", "Play"))
                }
                IconToggleButton(checked = item.favorite, onCheckedChange = { favorite(item.id, it) },
                    enabled = canEdit, modifier = Modifier.size(48.dp).testTag("library_favorite_${item.id}")
                        .semantics { contentDescription = ru.word("Избранное: $label", "Favorite: $label") }) {
                    LibraryMark(Mark.STAR, filled = item.favorite)
                }
                Box {
                    IconButton(onClick = { menu = true }, enabled = canEdit,
                        modifier = Modifier.size(48.dp).testTag("library_more_${item.id}")
                            .semantics { contentDescription = ru.word("Ещё: $label", "More options: $label") }) {
                        LibraryMark(Mark.MORE)
                    }
                    DropdownMenu(expanded = menu && canEdit, onDismissRequest = { menu = false }) {
                        DropdownMenuItem(text = { Text(ru.word("Переименовать", "Rename")) },
                            modifier = Modifier.testTag("library_rename"), onClick = { menu = false; onEdit(LibraryDialog.RENAME) })
                        DropdownMenuItem(text = { Text(ru.word("Убрать из медиатеки", "Remove from library")) },
                            modifier = Modifier.testTag("library_remove"), onClick = { menu = false; onEdit(LibraryDialog.REMOVE) })
                    }
                }
            }
        }
    }
}

@Composable
private fun LibraryPreview(path: String?, id: String, modifier: Modifier) {
    val image = key(path, id) {
        produceState<ImageBitmap?>(initialValue = null, path) {
            if (path != null) value = withContext(Dispatchers.IO) { readPreview(path) }
        }.value
    }
    Surface(modifier.aspectRatio(16f / 10f), shape = MaterialTheme.shapes.small,
        color = MaterialTheme.colorScheme.secondaryContainer, contentColor = MaterialTheme.colorScheme.onSecondaryContainer) {
        if (image == null) {
            Box(Modifier.fillMaxSize().testTag("library_fallback_$id"), contentAlignment = Alignment.Center) {
                LibraryMark(Mark.FRAME, modifier = Modifier.size(30.dp))
            }
        } else Image(image, contentDescription = null, modifier = Modifier.fillMaxSize().testTag("library_preview_$id"),
            contentScale = ContentScale.Crop)
    }
}

private fun readPreview(path: String): ImageBitmap? {
    // Host passes an internal derivative, not a selected document. A missing/evicted or corrupt cache
    // file never makes the video unplayable. Inspect bounds before allocating even for a bad cache.
    val file = File(path)
    return try {
        if (!file.isFile || file.length() !in 1L..1_048_576L) return null
        val probe = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, probe)
        if (probe.outMimeType != "image/jpeg" || probe.outWidth !in 1..1024 || probe.outHeight !in 1..1024) return null
        val options = BitmapFactory.Options().apply {
            inSampleSize = if (maxOf(probe.outWidth, probe.outHeight) > 640) 2 else 1
        }
        BitmapFactory.decodeFile(path, options)?.asImageBitmap()
    } catch (_: SecurityException) { null }
}

@Composable
private fun LibraryEditDialog(
    ru: Boolean, item: LibraryRowUi, action: LibraryDialog, dismiss: () -> Unit,
    rename: (String) -> Unit, remove: () -> Unit
) {
    val removing = action == LibraryDialog.REMOVE
    var draft by remember { mutableStateOf(item.label(ru)) }
    val name = draft.trim()
    val valid = validLibraryTitle(name)
    val base = ru.word("Убрать из медиатеки?", "Remove from library?")
    AlertDialog(onDismissRequest = dismiss, title = {
        Text(if (removing) base else ru.word("Переименовать видео", "Rename video"))
    }, text = {
        Column(Modifier.verticalScroll(rememberScrollState())) {
            if (removing) {
                Text(ru.word("«${item.label(ru)}» и его история просмотра исчезнут из медиатеки. Сам файл останется на месте.",
                    "“${item.label(ru)}” and its viewing history will be removed from the library. The original file will be kept."))
            } else {
                OutlinedTextField(value = draft, onValueChange = { if (it.length <= 200) draft = it },
                    singleLine = true, modifier = Modifier.fillMaxWidth().testTag("library_title_input"),
                    label = { Text(ru.word("Название", "Title")) }, isError = !valid && draft.isNotEmpty(),
                    supportingText = {
                        Text(if (!valid && draft.isNotEmpty()) ru.word("Введите название, а не путь или ссылку.", "Enter a title, not a path or link.")
                            else ru.word("Изменится только название в Кадре.", "Only the title in Kadr will change."))
                    })
            }
        }
    }, confirmButton = {
        TextButton(onClick = { if (removing) remove() else if (valid) rename(name) }, enabled = removing || valid,
            modifier = Modifier.heightIn(min = 48.dp).testTag(if (removing) "library_confirm_remove" else "library_confirm_rename")) {
            Text(if (removing) ru.word("Убрать", "Remove") else ru.word("Сохранить", "Save"))
        }
    }, dismissButton = {
        TextButton(onClick = dismiss, modifier = Modifier.heightIn(min = 48.dp).testTag("library_dialog_cancel")) {
            Text(ru.word("Отмена", "Cancel"))
        }
    })
}

private enum class Mark { ADD, PLAY, STAR, MORE, FRAME }

@Composable
private fun LibraryMark(mark: Mark, filled: Boolean = true, modifier: Modifier = Modifier.size(20.dp)) {
    val ink = LocalContentColor.current
    Canvas(modifier) {
        scale(size.width / 24f, pivot = Offset.Zero) {
            val stroke = Stroke(width = 1.7f, cap = StrokeCap.Round)
            when (mark) {
                Mark.ADD -> {
                    drawLine(ink, Offset(4f, 12f), Offset(20f, 12f), 2f, StrokeCap.Round)
                    drawLine(ink, Offset(12f, 4f), Offset(12f, 20f), 2f, StrokeCap.Round)
                }
                Mark.PLAY -> drawPath(Path().apply { moveTo(7f, 3.8f); lineTo(20f, 12f); lineTo(7f, 20.2f); close() }, ink)
                Mark.MORE -> listOf(5f, 12f, 19f).forEach { drawCircle(ink, 1.8f, Offset(it, 12f)) }
                Mark.FRAME -> {
                    drawRoundRect(ink, Offset(1.5f, 4.5f), Size(21f, 15f), CornerRadius(3f), style = stroke)
                    drawPath(Path().apply { moveTo(9f, 8f); lineTo(16f, 12f); lineTo(9f, 16f); close() }, ink)
                }
                Mark.STAR -> {
                    val path = Path().apply { moveTo(12f, 2.5f); lineTo(15f, 8.6f); lineTo(21.8f, 9.6f)
                        lineTo(16.9f, 14.3f); lineTo(18.1f, 21.2f); lineTo(12f, 18f); lineTo(5.9f, 21.2f)
                        lineTo(7.1f, 14.3f); lineTo(2.2f, 9.6f); lineTo(9f, 8.6f); close() }
                    if (filled) drawPath(path, ink) else drawPath(path, ink, style = stroke)
                }
            }
        }
    }
}
