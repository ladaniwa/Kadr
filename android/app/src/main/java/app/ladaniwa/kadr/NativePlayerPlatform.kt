package app.ladaniwa.kadr

import android.app.Activity
import android.app.AppOpsManager
import android.app.PictureInPictureParams
import android.content.pm.PackageManager
import android.graphics.Rect
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.provider.Settings
import android.util.Rational
import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer

/** All fields are Activity/main-thread scoped; no retained Activity, engine, routes or tokens. */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
internal class NativePlayerPlatform(private val activity: Activity) {
    private val foreground = PlayerWindowPolicy()
    private val handler = Handler(Looper.getMainLooper())
    private val audio = activity.getSystemService(AudioManager::class.java)
    private val pipFeature = activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
    private var pipAllowed = false
    private var player: Player? = null
    private var surface: View? = null
    private var transport: PlayerSystemSession? = null
    private var externalAction: () -> Unit = {}
    private var sessionUnavailable = false
    private var inPip = false
    private var russian = activity.resources.configuration.locales[0].language == "ru"
    private var previousVolumeStream = AudioManager.USE_DEFAULT_STREAM_TYPE
    private var originalBrightness = -1f
    private var wantedBrightness: Float? = null
    private var wantImmersive = false
    private var hiddenByUs = false
    private var restoreLightStatus = false
    private var restoreLightNavigation = false
    private var restoreMask = 0
    private var restoreBehavior = WindowInsetsControllerCompat.BEHAVIOR_DEFAULT
    private val deadline = Runnable {
        foreground.clearEntry()
        if (!foreground.mayContinue(actualPip(), now())) player?.pause()
        sync()
    }

    private val changes = object : Player.Listener {
        override fun onEvents(source: Player, events: Player.Events) {
            if (player !== source) return
            sync()
            if (actualPip() && (events.contains(Player.EVENT_VIDEO_SIZE_CHANGED) ||
                events.contains(Player.EVENT_PLAY_WHEN_READY_CHANGED))) refreshPip()
        }
    }

    fun onStart() { foreground.start(); sync() }
    fun onResume() {
        handler.removeCallbacks(deadline)
        foreground.resume()
        pipAllowed = hasPipAccess()
        syncWindow()
        sync()
    }

    /** Normal backgrounding pauses immediately. Only a *user-initiated*, still visible transition
     * can finish across onPause; it cannot start playback. Stop, failure or a deadline revokes it. */
    fun onPause(): Boolean {
        val canContinue = foreground.pause(actualPip(), now())
        if (!canContinue) player?.pause()
        syncWindow()
        sync()
        return canContinue
    }

    fun onStop() {
        foreground.stop()
        handler.removeCallbacks(deadline)
        player?.pause() // Dismissing a PiP can still report true until after onStop.
        releaseTransport()
        syncWindow()
    }

    fun bind(engine: Player, videoView: View, onExternalTransport: () -> Unit = {}) {
        if (player === engine && surface === videoView) { sync(); return }
        unbind()
        player = engine
        externalAction = onExternalTransport
        surface = videoView
        inPip = activity.isInPictureInPictureMode
        previousVolumeStream = activity.volumeControlStream
        originalBrightness = activity.window.attributes.screenBrightness
        activity.volumeControlStream = AudioManager.STREAM_MUSIC
        engine.addListener(changes)
        syncWindow()
        sync()
    }

    /** Call before releasing/replacing the decoder. Never gives its successor playback authority. */
    fun unbind() {
        handler.removeCallbacks(deadline)
        foreground.clearEntry()
        val old = player
        player = null
        val closeEmptyPip = old != null && actualPip() && foreground.mayControl(true) &&
            !activity.isChangingConfigurations && !activity.isFinishing && !activity.isDestroyed
        old?.removeListener(changes)
        releaseTransport()
        if (old != null) {
            activity.volumeControlStream = previousVolumeStream
            applyBrightness(originalBrightness)
            applyImmersive(false)
        }
        externalAction = {}
        surface = null
        inPip = false
        wantedBrightness = null
        wantImmersive = false
        sessionUnavailable = false
        // Never expose the library or logins in a tiny PiP after its video failed/closed.
        if (closeEmptyPip) activity.finish()
    }

    fun setLanguage(russian: Boolean) {
        if (this.russian == russian) return
        this.russian = russian
        sync()
        if (actualPip()) refreshPip()
    }

    private fun owns(engine: Player): Boolean = player === engine && foreground.mayControl(actualPip()) &&
        !activity.isFinishing && !activity.isDestroyed && engine.currentMediaItem != null &&
        engine.playerError == null && (engine.playbackState == Player.STATE_BUFFERING || engine.playbackState == Player.STATE_READY)

    private fun sync() {
        val engine = player
        if (engine == null || !foreground.mayContinue(actualPip(), now()) ||
            engine.currentMediaItem == null || engine.playerError != null ||
            engine.playbackState !in Player.STATE_BUFFERING..Player.STATE_READY) {
            releaseTransport()
            return
        }
        if (owns(engine)) {
            if (transport == null && !sessionUnavailable) {
                try { transport = PlayerSystemSession(activity, engine, externalAction) { owns(engine) } }
                catch (_: RuntimeException) {
                    // A faulty/disabled OEM media service must not kill the in-app player.
                    sessionUnavailable = true
                }
            }
            transport?.show(russian)
        }
    }

    private fun releaseTransport() {
        val old = transport
        transport = null
        old?.close()
    }

    @Suppress("DEPRECATION")
    private fun hasPipAccess(): Boolean {
        if (!pipFeature) return false
        return try {
            val ops = activity.getSystemService(AppOpsManager::class.java) ?: return false
            val mode = if (Build.VERSION.SDK_INT >= 29)
                ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_PICTURE_IN_PICTURE, Process.myUid(), activity.packageName)
            else ops.checkOpNoThrow(AppOpsManager.OPSTR_PICTURE_IN_PICTURE, Process.myUid(), activity.packageName)
            mode == AppOpsManager.MODE_ALLOWED || mode == AppOpsManager.MODE_DEFAULT ||
                (Build.VERSION.SDK_INT >= 29 && mode == AppOpsManager.MODE_FOREGROUND)
        } catch (_: RuntimeException) { false }
    }

    fun canEnterPip(): Boolean {
        val engine = player ?: return false
        val size = engine.videoSize
        return pipAllowed && foreground.isResumed && !actualPip() && owns(engine) && !sessionUnavailable &&
            engine.currentTracks.isTypeSelected(C.TRACK_TYPE_VIDEO) && size.width > 0 && size.height > 0
    }

    fun enterPip(): Boolean {
        pipAllowed = hasPipAccess()
        if (!canEnterPip()) return false
        // Other player listeners may have rendered the menu before our first ready event.
        // Create/recheck the current session here before asking Android to pin a window.
        sync()
        if (transport == null || !foreground.requestPip(now())) return false
        handler.removeCallbacks(deadline)
        handler.postDelayed(deadline, PlayerWindowPolicy.ENTRY_TIMEOUT_MS)
        val accepted = try { activity.enterPictureInPictureMode(params()) } catch (_: RuntimeException) { false }
        if (!accepted) {
            handler.removeCallbacks(deadline)
            deadline.run()
        }
        return accepted
    }

    /** No play() during either transition. On older builds onPause can precede entry callback. */
    fun onPipModeChanged(inPip: Boolean) {
        if (this.inPip == inPip) return
        this.inPip = inPip
        handler.removeCallbacks(deadline)
        foreground.clearEntry()
        // The mode callback may precede onResume. Preserve even a *paused* session's identity
        // through the visible resize; no start command is authorized until resume. Immediate
        // onStop or a bounded deadline revokes a dismissed/non-resumed window.
        if (!inPip && player != null && foreground.beginPipExit(now())) {
            handler.postDelayed(deadline, PlayerWindowPolicy.ENTRY_TIMEOUT_MS)
        }
        syncWindow()
        sync()
        if (inPip && actualPip()) refreshPip()
    }

    private fun actualPip() = activity.isInPictureInPictureMode
    private fun now() = SystemClock.uptimeMillis()

    private fun params(): PictureInPictureParams {
        val size = player?.videoSize
        val aspect = size?.let { videoAspect(it.width, it.height, it.pixelWidthHeightRatio) } ?: (16.0/9.0)
        val p = PictureInPictureParams.Builder()
            .setAspectRatio(Rational(PlayerWindowPolicy.pipNumerator(aspect), 10000))
        surface?.let { view ->
            val rect = Rect()
            if (view.getGlobalVisibleRect(rect) && !rect.isEmpty) p.setSourceRectHint(rect)
        }
        transport?.let { p.setActions(listOf(it.pipAction(russian))) }
        if (Build.VERSION.SDK_INT >= 31) p.setAutoEnterEnabled(false)
        return p.build()
    }
    private fun refreshPip() {
        if (player == null || !actualPip()) return
        try { activity.setPictureInPictureParams(params()) } catch (_: RuntimeException) {}
    }

    fun setImmersive(enabled: Boolean) {
        wantImmersive = enabled && player != null
        syncWindow()
    }

    private fun syncWindow() {
        if (player == null) return
        val local = foreground.isResumed && !actualPip()
        applyBrightness(if (local) wantedBrightness ?: originalBrightness else originalBrightness)
        applyImmersive(local && wantImmersive)
    }

    private fun applyImmersive(hide: Boolean) {
        if (hide == hiddenByUs) return
        val decor = activity.window.decorView
        val bars = WindowCompat.getInsetsController(activity.window, decor)
        val status = WindowInsetsCompat.Type.statusBars()
        val nav = WindowInsetsCompat.Type.navigationBars()
        if (hide) {
            val insets = ViewCompat.getRootWindowInsets(decor)
            restoreMask = (if (insets?.isVisible(status) != false) status else 0) or
                (if (insets?.isVisible(nav) != false) nav else 0)
            restoreLightStatus = bars.isAppearanceLightStatusBars
            restoreLightNavigation = bars.isAppearanceLightNavigationBars
            restoreBehavior = bars.systemBarsBehavior
            // Transient bars are drawn over the dark cinematic surface even in a light system theme.
            bars.isAppearanceLightStatusBars = false
            bars.isAppearanceLightNavigationBars = false
            // No gesture exclusion rects, key interception, activity orientation lock or kiosk mode.
            bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            bars.hide(WindowInsetsCompat.Type.systemBars())
        } else {
            bars.isAppearanceLightStatusBars = restoreLightStatus
            bars.isAppearanceLightNavigationBars = restoreLightNavigation
            bars.systemBarsBehavior = restoreBehavior
            if (restoreMask != 0) bars.show(restoreMask)
        }
        hiddenByUs = hide
    }

    private fun applyBrightness(value: Float) {
        val a = activity.window.attributes
        if (a.screenBrightness != value) {
            a.screenBrightness = value
            activity.window.attributes = a
        }
    }

    fun brightnessFraction(): Float {
        val current = activity.window.attributes.screenBrightness
        if (current >= 0f && current.isFinite()) return current.coerceIn(0f, 1f)
        // Approximate inherited brightness when Android is using adaptive brightness.
        return try { (Settings.System.getInt(activity.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 128) / 255f).coerceIn(0f, 1f) }
            catch (_: RuntimeException) { .5f }
    }
    fun setBrightness(fraction: Float): Boolean {
        if (player == null || !foreground.isResumed || actualPip() || !fraction.isFinite()) return false
        wantedBrightness = fraction.coerceIn(.04f, 1f) // never leave the user with a black screen
        syncWindow()
        return true
    }

    private fun audioMin(manager: AudioManager) = if (Build.VERSION.SDK_INT >= 28)
        manager.getStreamMinVolume(AudioManager.STREAM_MUSIC) else 0

    val canSetVolume: Boolean get() = try {
        val manager = audio
        manager != null && !manager.isVolumeFixed && manager.getStreamMaxVolume(AudioManager.STREAM_MUSIC) > audioMin(manager)
    } catch (_: RuntimeException) { false }

    fun volumeFraction(): Float = try {
        val manager = audio
        if (manager == null) 0f else {
            val lo = audioMin(manager)
            val hi = manager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            val value = manager.getStreamVolume(AudioManager.STREAM_MUSIC)
            if (hi > lo) ((value-lo).toFloat()/(hi-lo)).coerceIn(0f,1f) else 0f
        }
    } catch (_: RuntimeException) { 0f }

    fun setVolume(fraction: Float): Boolean {
        if (player == null || !foreground.isResumed || actualPip() || !canSetVolume) return false
        val manager = audio ?: return false
        return try {
            val stream = AudioManager.STREAM_MUSIC
            val value = PlayerWindowPolicy.volumeIndex(audioMin(manager), manager.getStreamMaxVolume(stream), fraction)
            if (value < 0) return false
            // Only a deliberate player gesture changes the media stream. Never change ringer,
            // request routing/DND access or bypass the platform's safe headphone volume limit.
            if (value != manager.getStreamVolume(stream)) manager.setStreamVolume(stream, value, AudioManager.FLAG_SHOW_UI)
            true
        } catch (_: RuntimeException) { false }
    }

    companion object {
        fun configure(builder: ExoPlayer.Builder): ExoPlayer.Builder = builder
            .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), true)
            .setHandleAudioBecomingNoisy(true)
            // Media3 observes the active audio stream and emits device-volume events.
            // The existing owner-scoped onEvents hook refreshes the UI; Android handles the keys.
            .setDeviceVolumeControlEnabled(true)
    }
}
