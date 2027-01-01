package app.ladaniwa.kadr

import android.graphics.Bitmap
import android.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import android.content.ContentValues
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.net.Uri
import android.os.Environment
import android.os.Process
import android.os.SystemClock
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.view.accessibility.AccessibilityNodeInfo
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.media3.common.Player
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModelProvider
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.*
import java.io.File
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.abs

/** Real picker, OS grant, native library and decoder. No store reads, injected results or test grants. */
internal class DurableSafChecks(private val compose: ComposeTestRule) {
    private val ui = HorizonUi(compose)
    private val inst = InstrumentationRegistry.getInstrumentation()
    private val app = inst.targetContext
    private val resolver = app.contentResolver
    private val bytes get() = inst.context.assets.open("library-probe.mp4").use { it.readBytes() }
    private val marker get() = File(app.cacheDir, "b3-instrumentation-cold-saf.json")
    private data class Fixture(val name: String, val media: Uri)
    private data class Saved(val fixture: Fixture, val doc: Uri, val id: String, val alias: String)
    private val rowPrefix = "library_row_"

    private fun waitFor(label: String, probe: () -> Boolean) {
        val end = SystemClock.elapsedRealtime() + 20_000
        while (!probe()) {
            assertTrue(label, SystemClock.elapsedRealtime() < end)
            SystemClock.sleep(80)
        }
    }
    private fun launch() = ActivityScenario.launch<MainActivity>(
        checkNotNull(app.packageManager.getLaunchIntentForPackage(app.packageName))).also { ui.select("library") }
    private fun fixture(payload: ByteArray = bytes): Fixture {
        val name = "Kadr-QA-${UUID.randomUUID().toString().take(12)}.mp4"
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, name)
            put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4")
            put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val row = checkNotNull(resolver.insert(
            MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values))
        try {
            checkNotNull(resolver.openOutputStream(row)).use { it.write(payload) }
            assertEquals(1, resolver.update(row, ContentValues().apply {
                put(MediaStore.MediaColumns.IS_PENDING, 0)
            }, null, null))
            return Fixture(name, row)
        } catch (e: Throwable) {
            resolver.delete(row, null, null)
            throw e
        }
    }

    private fun selectInSystemPicker(name: String) {
        // On stock API 35/37 the real picker is DocumentsUI (AOSP or Google system image).
        // No special app package-visibility permission, injected result, or provisioned grant.
        scroll(hasTestTag("open_document"))
        ui.click("open_document")
        var drawer = false
        var downloads = false
        fun click(node: AccessibilityNodeInfo): Boolean {
            var current: AccessibilityNodeInfo? = node
            while (current != null) {
                if (current.isClickable && current.isEnabled)
                    return current.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                current = current.parent
            }
            return false
        }
        fun find(n: AccessibilityNodeInfo, match: (AccessibilityNodeInfo) -> Boolean): AccessibilityNodeInfo? {
            if (match(n)) return n
            for (i in 0 until n.childCount) find(n.getChild(i) ?: continue, match)?.let { return it }
            return null
        }
        waitFor("select unique Downloads fixture in Android Files") {
            val root = inst.uiAutomation.rootInActiveWindow ?: return@waitFor false
            if (root.packageName?.toString() !in setOf("com.android.documentsui", "com.google.android.documentsui")) return@waitFor false
            val item = root.findAccessibilityNodeInfosByText(name).firstOrNull {
                it.isVisibleToUser && it.text?.toString() == name
            }
            if (item != null && click(item)) return@waitFor true
            if (!downloads) {
                val folder = find(root) { it.isVisibleToUser && it.text?.toString() in setOf("Downloads", "Загрузки") }
                if (folder != null && click(folder)) downloads = true
                else if (!drawer) {
                    val menu = find(root) { it.contentDescription?.toString() in setOf(
                        "Show roots", "Open navigation drawer", "Показать корневые каталоги", "Открыть меню навигации") }
                    if (menu != null && click(menu)) drawer = true
                }
            }
            false
        }
        waitFor("system picker returned to the host") {
            inst.uiAutomation.rootInActiveWindow?.packageName?.toString() == app.packageName
        }
    }

    private fun titleOf(uri: Uri): String? =
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst()) it.getString(0) else null
        }
    private fun grants() = resolver.persistedUriPermissions.associateBy { it.uri }
    private fun findNewDoc(f: Fixture, before: Set<Uri>, expectedBytes: ByteArray): Uri {
        waitFor("one new durable read grant was taken") { (grants().keys - before).isNotEmpty() }
        val permission = grants().filterKeys { it !in before }.values.single()
        assertTrue(permission.isReadPermission)
        assertFalse("no write permission retained", permission.isWritePermission)
        val uri = permission.uri
        assertTrue(DocumentsContract.isDocumentUri(app, uri))
        assertEquals(f.name, titleOf(uri))
        assertArrayEquals(expectedBytes, checkNotNull(resolver.openInputStream(uri)).use { it.readBytes() })
        return uri
    }
    private fun itemId(title: String): String {
        val byTitle = SemanticsMatcher("library row for exact imported title") {
            (it.config.getOrNull(SemanticsProperties.TestTag) ?: "").startsWith(rowPrefix)
        } and (hasText(title) or hasAnyDescendant(hasText(title)))
        scroll(byTitle)
        val node = compose.onNode(byTitle).assertIsDisplayed().fetchSemanticsNode()
        return node.config[SemanticsProperties.TestTag].removePrefix(rowPrefix).also { assertTrue(it.isNotBlank()) }
    }
    private fun scroll(match: SemanticsMatcher) {
        ui.await(hasTestTag("screen_library"))
        // Provider I/O and catalog commits are asynchronous. Only retry the known "item
        // not present yet" assertion: missing scroll actions / broken semantics must fail.
        val until = SystemClock.elapsedRealtime() + 12_000
        while (true) {
            try { ui.node("screen_library").performScrollToNode(match); return }
            catch (e: AssertionError) {
                if (e.message?.contains("No node found", ignoreCase = true) != true ||
                    SystemClock.elapsedRealtime() >= until) throw e
                SystemClock.sleep(80)
            }
        }
    }
    private fun allRowIds(): Set<String> {
        val list = ui.node("screen_library")
        list.performScrollToIndex(0)
        val ids = linkedSetOf<String>()
        // The disposable-device catalog is tiny. Collect only
        // currently composed rows at each item position, right through the sample.
        repeat(12) { index ->
            val rows = compose.onAllNodes(SemanticsMatcher("library rows") {
                it.config.getOrNull(SemanticsProperties.TestTag)?.startsWith(rowPrefix) == true
            }).fetchSemanticsNodes()
            ids += rows.map { it.config[SemanticsProperties.TestTag].removePrefix(rowPrefix) }
            if (compose.onAllNodesWithTag("play_demo").fetchSemanticsNodes().isNotEmpty()) return ids
            list.performScrollToIndex(index + 1)
        }
        error("Did not reach the sample at the end of this disposable catalog")
    }
    private fun see(tag: String) {
        scroll(hasTestTag(tag))
        ui.node(tag).assertIsDisplayed()
    }
    private fun click(tag: String) { see(tag); ui.click(tag) }
    private fun filter(name: String) {
        click("library_$name")
        ui.node("library_$name").assertIsSelected()
    }
    private fun remove(id: String, confirm: Boolean) {
        click("library_more_$id")
        ui.click("library_remove")
        ui.click(if (confirm) "library_confirm_remove" else "library_dialog_cancel")
    }
    private fun noPlayer(s: ActivityScenario<MainActivity>) = s.onActivity {
        assertNull("library must not automatically start the player", it.player)
        assertFalse(it.deck.isShown)
        assertFalse(it.deck.keepScreenOn)
    }
    private fun checkPaused(s: ActivityScenario<MainActivity>, uri: Uri, at: Long) {
        s.awaitStatus("explicit document, distinct 16s/160x96 fixture, paused at $at ms") { a ->
            a.rendered && !a.deck.keepScreenOn && a.player?.let { p ->
                !p.playWhenReady && !p.isPlaying && abs(p.currentPosition-at) <= 750 &&
                    p.duration in 15_900L..16_100L && p.videoSize.width == 160 && p.videoSize.height == 96 &&
                    p.currentMediaItem?.localConfiguration?.uri == uri
            } == true
        }
    }
    private fun verifyPrivate(s: ActivityScenario<MainActivity>, f: Fixture) {
        val done = CountDownLatch(1)
        var response: String? = null
        s.onActivity {
            assertFalse(it.web.isShown)
            it.web.evaluateJavascript("JSON.stringify([location.href,document.body.textContent])") { value ->
                response = value
                done.countDown()
            }
        }
        assertTrue(done.await(5, TimeUnit.SECONDS))
        val text = checkNotNull(response)
        assertTrue(text.contains("https://appassets.androidplatform.net/assets/Panel.html"))
        assertFalse(text.contains(f.name))
        assertFalse(text.contains("content://"))
    }
    private fun import(s: ActivityScenario<MainActivity>, f: Fixture, expected: ByteArray = bytes, duration: String = "0:16"): Pair<String, Uri> {
        // B5 also has an explicit online entry. SAF import itself must stay local: no remote browser,
        // no player owner and a real persisted provider URI, never a URL sent through the web bridge.
        s.onActivity { assertNull(it.window.decorView.findViewWithTag<android.view.View>("remote-address")); assertNull(it.player) }
        val before = grants().keys
        selectInSystemPicker(f.name)
        val doc = findNewDoc(f, before, expected)
        assertEquals("content",doc.scheme)
        verifyPrivate(s,f)
        s.onActivity { assertNull(it.window.decorView.findViewWithTag<android.view.View>("remote-address")) }
        ui.notice("Video added.", "Видео добавлено.") // committed result, not just picker return
        ui.enabled("open_document")
        val id = itemId(f.name)
        scroll(hasText(duration) and hasAnyAncestor(hasTestTag("$rowPrefix$id")))
        noPlayer(s)
        return id to doc
    }

    private fun verifyThumbnail(id: String) {
        val tag = "library_preview_$id"
        see(tag)
        // The distinct test film is a yellow rectangle outlined over teal. Assert the actual
        // rendered colors instead of passing merely because an Image composable exists.
        val image = checkNotNull(ui.node(tag).captureToImage().asAndroidBitmap().copy(Bitmap.Config.ARGB_8888, false))
        try {
            var teal = 0
            var yellow = 0
            for (i in 1..20) for (j in 1..12) {
                val pixel = image.getPixel(i*image.width/21, j*image.height/13)
                val r = Color.red(pixel); val g = Color.green(pixel); val b = Color.blue(pixel)
                if (r < 70 && g in 80..190 && b in 80..190) teal++
                if (r > 165 && g > 165 && b < 105) yellow++
            }
            assertTrue("library preview is the selected file's frame (teal=$teal, yellow=$yellow)",
                teal > 100 && yellow > 5)
        } finally { image.recycle() }
    }
    private fun seed(s: ActivityScenario<MainActivity>, f: Fixture): Saved {
        val (id, doc) = import(s, f)
        verifyThumbnail(id)
        val row = "$rowPrefix$id"
        filter("history"); ui.node(row).assertDoesNotExist()
        filter("favorites"); ui.node(row).assertDoesNotExist()
        filter("all")
        click("library_favorite_$id")
        filter("favorites"); see(row)
        click("library_more_$id"); ui.click("library_rename")
        val alias = "Library ${f.name.substringAfter("Kadr-QA-").substringBefore('.')}"
        ui.node("library_title_input").performTextReplacement(alias)
        ui.click("library_confirm_rename")
        assertEquals(id, itemId(alias))
        see("library_filename_$id")
        ui.node("library_filename_$id").assertTextEquals(f.name)
        click("library_play_$id")
        checkPaused(s, doc, 0)
        verifyPrivate(s, f)
        ui.playerClick("play_pause")
        s.awaitStatus("SAF playback begins") { it.player?.isPlaying == true }
        ui.playerClick("play_pause")
        ui.playerSeek(8000, 16_000)
        checkPaused(s, doc, 8000)
        var old: MainActivity? = null
        var engine: Player? = null
        var orient = Configuration.ORIENTATION_UNDEFINED
        s.onActivity {
            old = it
            engine = it.player
            val toLandscape = it.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
            orient = if (toLandscape) Configuration.ORIENTATION_LANDSCAPE else Configuration.ORIENTATION_PORTRAIT
            it.requestedOrientation = if (toLandscape) ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE else ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        }
        s.awaitStatus("rotated file playback keeps the same Activity, decoder and item") {
            it === old && it.player === engine && it.resources.configuration.orientation == orient &&
                (it.deck.width > it.deck.height) == (orient == Configuration.ORIENTATION_LANDSCAPE)
        }
        checkPaused(s, doc, 8000)
        s.recreate()
        s.awaitStatus("explicit recreation restores the selected file to a new owner") { it !== old && it.player != null && it.player !== engine }
        checkPaused(s, doc, 8000)
        s.moveToState(Lifecycle.State.CREATED)
        s.onActivity { assertNull(it.player); assertFalse(it.deck.keepScreenOn) }
        s.moveToState(Lifecycle.State.RESUMED)
        checkPaused(s, doc, 8000)
        ui.playerClick("back")
        see("$rowPrefix$id")
        noPlayer(s)
        return Saved(f, doc, id, alias)
    }

    private fun verifySaved(s: ActivityScenario<MainActivity>, saved: Saved) {
        val (f, doc, id, alias) = saved
        assertTrue("cold open retained a read grant", grants()[doc]?.isReadPermission == true)
        filter("favorites"); assertEquals(id, itemId(alias))
        filter("history"); assertEquals(id, itemId(alias))
        see("library_progress_$id")
        val range = ui.node("library_progress_$id").fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo]
        val fraction = (range.current-range.range.start)/(range.range.endInclusive-range.range.start)
        assertEquals("nonzero progress survived independent load", .5f, fraction, .06f)
        filter("all")
        val setBefore = grants().keys
        val rowsBefore = allRowIds()
        assertTrue(id in rowsBefore)
        selectInSystemPicker(f.name) // same real URI: preserve alias, row ID and saved time
        ui.notice("Video is already in your library.", "Видео уже в медиатеке.")
        ui.enabled("open_document")
        noPlayer(s)
        assertEquals(setBefore, grants().keys)
        assertEquals(id, itemId(alias))
        // Prove a same-URI re-import did not create a second entry, even if both
        // cards would not fit on screen. Traverse through to the footer sample.
        assertEquals(rowsBefore, allRowIds())
        click("library_play_$id")
        checkPaused(s, doc, 8000)
        ui.playerClick("back")
        see("library_more_$id")
        remove(id, confirm = false)
        see("$rowPrefix$id")
        assertTrue(grants()[doc]?.isReadPermission == true)
        remove(id, confirm = true)
        waitFor("removing final reference releases only that read grant") { doc !in grants().keys }
        assertEquals(setBefore - doc, grants().keys)
        ui.node("$rowPrefix$id").assertDoesNotExist()
        assertEquals(f.name, titleOf(f.media))
        assertArrayEquals("removal leaves original bytes intact", bytes,
            checkNotNull(resolver.openInputStream(f.media)).use { it.readBytes() })
    }
    private fun pack(saved: Saved): String = JSONObject().apply {
        put("name", saved.fixture.name); put("media", saved.fixture.media.toString())
        put("doc", saved.doc.toString()); put("id", saved.id); put("alias", saved.alias)
        put("pid", Process.myPid())
    }.toString()

    /**
     * Without a phase argument this always exercises a real fresh Activity/VM. For process death,
     * call this one case with -e safPhase seed, force-stop the target, then -e safPhase verify.
     * Only seed intentionally retains its own generated fixture across the two invocations.
     */
    fun savedLibrary() {
        val phase = InstrumentationRegistry.getArguments().getString("safPhase") ?: "all"
        require(phase in setOf("all", "seed", "verify"))
        if (phase == "verify") {
            val saved = JSONObject(marker.readText())
            assertNotEquals("external restart must replace the actual process", saved.getInt("pid"), Process.myPid())
            val f = Fixture(saved.getString("name"), Uri.parse(saved.getString("media")))
            require(Regex("Kadr-QA-[a-f0-9-]{12}\\.mp4").matches(f.name))
            assertEquals(f.name, titleOf(f.media))
            try {
                launch().use { verifySaved(it, Saved(f, Uri.parse(saved.getString("doc")),
                    saved.getString("id"), saved.getString("alias"))) }
            } finally {
                resolver.delete(f.media, null, null)
                marker.delete()
            }
            return
        }
        if (phase == "seed") assertFalse("finish the previous two-phase check first", marker.exists())
        val f = fixture()
        var keep = false
        try {
            lateinit var previous: PlaybackViewModel
            val saved = launch().use { s ->
                s.onActivity { previous = ViewModelProvider(it)[PlaybackViewModel::class.java] }
                seed(s, f)
            }
            if (phase == "seed") {
                marker.writeText(pack(saved))
                keep = true
            } else {
                launch().use { s ->
                    s.onActivity { assertNotSame(previous, ViewModelProvider(it)[PlaybackViewModel::class.java]) }
                    verifySaved(s, saved)
                }
            }
        } finally {
            if (!keep) resolver.delete(f.media, null, null)
        }
    }

    /** Import the original multitrack fixture through Android Files; release only its row and grant. */
    fun withTrackDocument(assetName:String="player-tracks-probe.mp4",block: (ActivityScenario<MainActivity>, Uri) -> Unit) {
        val payload = inst.context.assets.open(assetName).use { it.readBytes() }
        val f = fixture(payload)
        var row: String? = null
        try {
            launch().use { s ->
                val (id, doc) = import(s, f, payload, "0:48")
                row = id
                click("library_play_$id")
                s.awaitStatus("actual 48-second multitrack document, not sample") { a ->
                    a.rendered && a.player?.let { p -> !p.playWhenReady && p.duration in 47_900L..48_100L &&
                        p.videoSize.width == 192 && p.videoSize.height == 108 &&
                        p.currentMediaItem?.localConfiguration?.uri == doc } == true
                }
                block(s, doc)
            }
        } finally {
            try { row?.let { id -> launch().use { remove(id, confirm = true) } } }
            finally { resolver.delete(f.media, null, null) }
        }
    }

    fun revokedGrant() {
        val f = fixture()
        try {
            val (id, doc) = launch().use { import(it, f) }
            // The fixture still exists. Only relinquish the exact test-selected durable grant.
            resolver.releasePersistableUriPermission(doc, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            assertFalse(doc in grants().keys)
            assertEquals(f.name, titleOf(f.media))
            launch().use { s ->
                noPlayer(s)
                see("$rowPrefix$id")
                // Some providers signal revocation only on opening. A stale enabled card may
                // trigger a retry, but that attempt must not open a fallback sample/player.
                val play = "library_play_$id"
                see(play)
                if (compose.onAllNodes(hasTestTag(play) and isEnabled()).fetchSemanticsNodes().isNotEmpty()) ui.node(play).performClick()
                val absent = hasTestTag("library_missing_$id") or hasTestTag("library_unreadable_$id")
                scroll(absent)
                compose.onNode(absent).assertIsDisplayed()
                see(play); ui.node(play).assertIsNotEnabled()
                noPlayer(s)
                assertFalse(doc in grants().keys)
                remove(id, confirm = true)
                ui.node("$rowPrefix$id").assertDoesNotExist()
                assertArrayEquals(bytes, checkNotNull(resolver.openInputStream(f.media)).use { it.readBytes() })
            }
        } finally { resolver.delete(f.media, null, null) }
        val junk = "Not a video; synthetic QA input.".toByteArray()
        val invalid = fixture(junk)
        try {
            launch().use { s ->
                ui.node("library_empty").assertExists()
                val before = grants().keys
                selectInSystemPicker(invalid.name)
                // No fake ActivityResult: Files actually granted this video/mp4 document,
                // but its bytes contain no media track. Rejection must roll back any new grant.
                ui.notice("The video is damaged or unreadable.", "Видео повреждено или не читается.")
                ui.node("library_empty").assertExists()
                noPlayer(s)
                assertEquals(before, grants().keys)
                assertArrayEquals(junk, checkNotNull(resolver.openInputStream(invalid.media)).use { it.readBytes() })
            }
        } finally { resolver.delete(invalid.media, null, null) }
    }
}
