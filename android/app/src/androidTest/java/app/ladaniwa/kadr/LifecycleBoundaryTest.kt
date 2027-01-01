package app.ladaniwa.kadr

import android.app.Activity
import android.app.Application
import android.app.Instrumentation
import android.content.ContentValues
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.os.Process
import android.os.SystemClock
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.view.Choreographer
import android.view.View
import androidx.lifecycle.ViewModelProvider
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/** Black-box lifecycle checks. No replacement WebView, simulated decoder or network. */
@RunWith(AndroidJUnit4::class)
class LifecycleBoundaryTest {
    @get:Rule val compose = createEmptyComposeRule()
    private val ui = HorizonUi(compose)
    private val instrumentation get() = InstrumentationRegistry.getInstrumentation()
    private val app get() = instrumentation.targetContext.applicationContext as Application

    private open class LifecycleObserver : Application.ActivityLifecycleCallbacks {
        override fun onActivityCreated(a: Activity, state: Bundle?) {}
        override fun onActivityStarted(a: Activity) {}
        override fun onActivityResumed(a: Activity) {}
        override fun onActivityPaused(a: Activity) {}
        override fun onActivityStopped(a: Activity) {}
        override fun onActivitySaveInstanceState(a: Activity, state: Bundle) {}
        override fun onActivityDestroyed(a: Activity) {}
    }

    private fun await(label: String, probe: () -> Boolean) {
        val deadline = SystemClock.uptimeMillis() + 20_000
        while (!probe()) {
            assertTrue(label, SystemClock.uptimeMillis() < deadline)
            // Yield to real UI work rather than sleeping to engineer an ordering.
            val nextFrame = CountDownLatch(1)
            instrumentation.runOnMainSync {
                Choreographer.getInstance().postFrameCallback { nextFrame.countDown() }
            }
            assertTrue("$label: UI did not dispatch a frame", nextFrame.await(5, TimeUnit.SECONDS))
        }
    }

    private fun ActivityScenario<MainActivity>.awaitView(label: String, probe: (MainActivity) -> Boolean) {
        await(label) {
            var result = false
            onActivity { result = probe(it) }
            result
        }
    }

    private fun ActivityScenario<MainActivity>.js(script: String): String? {
        val callback = CountDownLatch(1)
        var result: String? = null
        onActivity { a -> a.web.evaluateJavascript(script) { result = it; callback.countDown() } }
        assertTrue("WebView evaluation did not complete", callback.await(5, TimeUnit.SECONDS))
        return result
    }

    private fun ActivityScenario<MainActivity>.awaitIdlePanel() {
        ui.enabled("open_document")
        ui.node("open_document").performScrollTo().assertIsDisplayed()
        awaitView("hidden transport attached, not accessible; no player or display owner") {
            it.web.isAttachedToWindow &&
                it.web.importantForAccessibility == View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS &&
                !it.deck.isShown && !it.deck.keepScreenOn && it.player == null
        }
        await("trusted document handshook, with no confirmed or requested player") {
            js("""location.href==='https://appassets.androidplatform.net/assets/Panel.html'
                && typeof channel!=='undefined' && channel.state().stage==='active'
                && !channel.owner().id && !channel.state().transition && !document.getElementById('play').disabled""") == "true"
        }
    }

    private fun ActivityScenario<MainActivity>.playBundled() {
        awaitIdlePanel()
        ui.click("play_demo", scroll = true)
        awaitView("real first frame, foreground playback and display ownership") {
            it.rendered && it.deck.keepScreenOn && it.player?.isPlaying == true
        }
    }

    @Test
    @SdkSuppress(minSdkVersion = 29) // postCreated follows the whole Activity.onCreate.
    fun rotationRequestedBeforePanelReadyRecovers() {
        val first = AtomicReference<MainActivity>()
        val requestedBeforeReady = AtomicBoolean()
        val replacementResumed = CountDownLatch(1)
        var target = Configuration.ORIENTATION_UNDEFINED
        val observer = object : LifecycleObserver() {
            override fun onActivityPostCreated(a: Activity, state: Bundle?) {
                if (a !is MainActivity || !first.compareAndSet(null, a)) return
                // No committed document exists yet, so the bridge handshake cannot
                // have published readiness before this rotation request.
                requestedBeforeReady.set(!a.canPick && a.web.copyBackForwardList().currentIndex < 0 &&
                    a.player == null && !a.rendered)
                val landscape = a.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
                target = if (landscape) Configuration.ORIENTATION_LANDSCAPE else Configuration.ORIENTATION_PORTRAIT
                a.requestedOrientation = if (landscape) ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
                    else ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
            }
            override fun onActivityResumed(a: Activity) {
                if (a is MainActivity && first.get() != null && a !== first.get() &&
                    a.resources.configuration.orientation == target) replacementResumed.countDown()
            }
        }
        app.registerActivityLifecycleCallbacks(observer)
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                assertTrue("rotation was requested before native panel readiness", requestedBeforeReady.get())
                assertTrue("system did not recreate into requested orientation",
                    replacementResumed.await(20, TimeUnit.SECONDS))
                scenario.onActivity {
                    assertTrue(first.get().isDestroyed)
                    assertNotSame(first.get(), it)
                    assertEquals(target, it.resources.configuration.orientation)
                }
                scenario.playBundled()
            }
        } finally {
            app.unregisterActivityLifecycleCallbacks(observer)
        }
    }

    @Test
    fun retiredViewCallbacksCannotControlNewActivity() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.playBundled()
            val retired = mutableListOf<Pair<View, View>>()
            // Exercise rapid Activity/engine turnover without waiting for the
            // intermediate panel handshakes. The final successor must restore paused.
            repeat(3) {
                scenario.onActivity { retired += it.closeButton to it.toggle }
                scenario.recreate()
            }
            scenario.awaitView("last recreation restored a paused decoder, not autoplay") {
                it.rendered && it.player?.playWhenReady == false && !it.deck.keepScreenOn
            }
            scenario.onActivity { assertTrue(it.toggle.performClick()) }
            scenario.awaitView("explicit play on the successor") { it.player?.isPlaying == true }
            val expected = AtomicReference<androidx.media3.common.Player>()
            scenario.onActivity { current ->
                val owner = checkNotNull(current.player)
                expected.set(owner)
                for ((close, toggle) in retired) {
                    assertFalse(close.isAttachedToWindow)
                    assertFalse(toggle.isAttachedToWindow)
                    // Deliberately deliver callbacks retained from detached views
                    // AFTER replacement. Do not invoke a private lifecycle method.
                    // Removing these listeners on destroy is also correct.
                    close.performClick()
                    toggle.performClick()
                }
                assertSame("late clicks must not replace/release the successor", owner, current.player)
                assertTrue("late clicks must not change play intent", owner.playWhenReady)
                assertTrue(current.deck.keepScreenOn)
            }
            assertEquals("replacement bridge owner survived", "true", scenario.js(
                "!!channel.owner().id && channel.owner().id===channel.state().confirmed.id && !channel.state().transition"))
            scenario.onActivity {
                assertSame("replacement survived asynchronous UI/bridge delivery", expected.get(), it.player)
                assertTrue(expected.get().playWhenReady)
                assertTrue(it.closeButton.performClick())
            }
            scenario.awaitIdlePanel() // native exit, JS stop and ownership ACK
            scenario.latePickerCannotCancelSuccessor()
        }
    }

    private fun ActivityScenario<MainActivity>.latePickerCannotCancelSuccessor() {
        val uri = Uri.parse("content://fixture.kadr/document/synthetic-probe")
        val probeEntered = CountDownLatch(1)
        val releaseProbe = CountDownLatch(1)
        val releasedByTest = AtomicBoolean()
        val previousModel = AtomicReference<PlaybackViewModel>()
        val previousPicker = ui.retainedAction("open_document")
        val previousActivity = AtomicReference<MainActivity>()
        val previousSelection = AtomicReference<DocumentValidation.Selection<Uri>>()
        val previousSnapshot = AtomicReference<PlaybackSnapshot>()
        try {
            onActivity { a ->
                previousActivity.set(a)
                val retained = ViewModelProvider(a)[PlaybackViewModel::class.java]
                previousModel.set(retained)
                // Controlled asynchronous provider verdict. This exercises the
                // real retained DocumentValidation worker/model and stale UI
                // callback, not SAF permission acquisition or provider I/O.
                // No timing assumption about an actual provider being slow.
                retained.state.select(uri.toString(), 0L)
                assertTrue(retained.validation.start(uri, null) {
                    probeEntered.countDown()
                    releasedByTest.set(releaseProbe.await(60, TimeUnit.SECONDS))
                    false // rejected document
                })
                previousSelection.set(checkNotNull(retained.validation.pending))
                previousSnapshot.set(retained.state.snapshot)
            }
            assertTrue("retained document probe entered its worker", probeEntered.await(5, TimeUnit.SECONDS))
            recreate()
            ui.enabled("open_document")
            ui.expectText("open_document", "Cancel check", "Отменить проверку", "Cancel", "Отмена")
            expectNotice("Checking video…", "Проверяем видео…")
            onActivity { current ->
                val model = ViewModelProvider(current)[PlaybackViewModel::class.java]
                assertSame("the real pending probe survived the owner replacement", previousModel.get(), model)
                assertSame(previousSelection.get(), model.validation.pending)
                assertEquals(previousSnapshot.get(), model.state.snapshot)
                assertNull(current.player)
                assertTrue(previousActivity.get().isDestroyed)
                assertNotSame(previousActivity.get(), current)

                // Deliver the real action captured from the retired Compose semantics
                // node, not a newly looked-up node and not a private Activity method.
                previousPicker()
                assertSame("retired picker cancelled the live validation",
                    previousSelection.get(), model.validation.pending)
                assertEquals("retired picker cleared the live document",
                    previousSnapshot.get(), model.state.snapshot)
                assertNull(model.documentResult.value)
                assertNull(current.player)
            }
            expectNotice("Checking video…", "Проверяем видео…")
            releaseProbe.countDown()
            expectNotice("Choose a readable video file.", "Выберите доступный видеофайл.")
            ui.enabled("open_document")
            onActivity { assertNull(it.player) }
            assertTrue("controlled probe must be released by the test, not time out", releasedByTest.get())
            awaitIdlePanel()
        } finally {
            releaseProbe.countDown() // never occupy a worker slot on assertion failure
        }
    }

    @Test
    fun activeRendererLossDoesNotRestoreClosedPlayback() {
        assumeTrue(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_VIEW_RENDERER_TERMINATE))
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.playBundled()
            scenario.onActivity {
                assertTrue("the actual WebView renderer must terminate",
                    WebViewCompat.getWebViewRenderProcess(it.web)?.terminate() == true)
            }
            scenario.expectRendererFailure()
            scenario.awaitView("renderer failure releases active playback and display") {
                it.player == null && !it.deck.isShown && !it.deck.keepScreenOn
            }
            scenario.onActivity { assertTrue(it.restart.performClick()) }
            scenario.awaitIdlePanel() // A previously playing viewing is NOT restored.
            scenario.playBundled()
        }
    }

    @Test
    @SdkSuppress(minSdkVersion = 29) // inject only after the Activity's own complete save.
    fun restoringDocumentWithoutReadGrantReturnsToPicker() {
        val resolver = app.contentResolver
        val filename = "Kadr-restore-fixture-${UUID.randomUUID()}.mp4"
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, filename)
            put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4")
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }
        val row = checkNotNull(resolver.insert(
            MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values))
        try {
            val original = app.resources.openRawResource(R.raw.dusk).use { it.readBytes() }
            checkNotNull(resolver.openOutputStream(row)).use { it.write(original) }
            assertEquals(1, resolver.update(row, ContentValues().apply {
                put(MediaStore.MediaColumns.IS_PENDING, 0)
            }, null, null))
            // Use the published row's real volume, relative path, and actual
            // filename, not an assumed path or a nonexistent document ID.
            val path = checkNotNull(resolver.query(row, arrayOf(MediaStore.MediaColumns.VOLUME_NAME,
                MediaStore.MediaColumns.RELATIVE_PATH, MediaStore.MediaColumns.DISPLAY_NAME,
                MediaStore.MediaColumns.MIME_TYPE), null, null, null)).use {
                assertTrue(it.moveToFirst())
                assertEquals(MediaStore.VOLUME_EXTERNAL_PRIMARY, it.getString(0))
                assertEquals(filename, it.getString(2))
                assertEquals("video/mp4", it.getString(3))
                it.getString(1).trimEnd('/') + "/" + it.getString(2)
            }
            assertArrayEquals("real, decodable bundled fixture exists before restore", original,
                checkNotNull(resolver.openInputStream(row)).use { it.readBytes() })
            // Stock API 35 ExternalStorageProvider names files as volume:path.
            val uri = DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:$path")
            checkRestorationDenied(uri)
        } finally {
            resolver.delete(row, null, null) // only the synthetic fixture
        }
    }

    private fun checkRestorationDenied(uri: Uri) {
        fun grant() = app.checkUriPermission(uri, Process.myPid(), Process.myUid(),
            Intent.FLAG_GRANT_READ_URI_PERMISSION)
        assertEquals(PackageManager.PERMISSION_DENIED, grant())
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.awaitIdlePanel()
            val old = AtomicReference<MainActivity>()
            scenario.onActivity { old.set(it) }
            val injected = AtomicBoolean()
            val exposed = AtomicBoolean()
            fun observe(a: MainActivity) {
                if (a.player != null || a.rendered || a.deck.visibility == View.VISIBLE || a.deck.keepScreenOn)
                    exposed.set(true)
            }
            val observer = object : LifecycleObserver() {
                override fun onActivityPostCreated(a: Activity, state: Bundle?) {
                    if (a !is MainActivity || a === old.get()) return
                    observe(a)
                    a.deck.viewTreeObserver.addOnGlobalLayoutListener { observe(a) }
                    a.documentNotice.addTextChangedListener(object : android.text.TextWatcher {
                        override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
                        override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) { observe(a) }
                        override fun afterTextChanged(s: android.text.Editable?) {}
                    })
                }
                override fun onActivityPostSaveInstanceState(a: Activity, state: Bundle) {
                    if (a !is MainActivity || a !== old.get()) return
                    // Synthetic private saved-state input, not a simulated picker grant.
                    // It emulates Android retaining a previously selected URI, not the grant.
                    state.putString("localDocument", uri.toString())
                    state.putLong("localTime", 9_000L)
                    // recreate() alone retains the ViewModel; clear the public
                    // store to exercise Bundle reconstruction. Not an OS process kill.
                    a.viewModelStore.clear()
                    injected.set(true)
                }
            }
            val filter = IntentFilter(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                addDataType("video/*")
            }
            val monitor = instrumentation.addMonitor(filter,
                Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null), true)
            app.registerActivityLifecycleCallbacks(observer)
            try {
                scenario.recreate()
                assertTrue("expected a saved-state restoration, not a fresh launch", injected.get())
                scenario.expectNotice("Choose a readable video file.", "Выберите доступный видеофайл.")
                ui.enabled("open_document")
                scenario.onActivity {
                    observe(it)
                    assertNull(it.player)
                    assertFalse(it.rendered)
                }
                scenario.awaitIdlePanel()
                assertFalse("no visible deck or decoder before invalid-document feedback", exposed.get())
                assertEquals("must not reopen system picker on its own", 0, monitor.hits)
                assertEquals(PackageManager.PERMISSION_DENIED, grant())
                scenario.playBundled() // ordinary explicit opening still works after rejection
            } finally {
                app.unregisterActivityLifecycleCallbacks(observer)
                instrumentation.removeMonitor(monitor)
            }
        }
    }
}
