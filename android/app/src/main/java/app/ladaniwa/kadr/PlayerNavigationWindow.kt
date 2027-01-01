package app.ladaniwa.kadr

import android.app.Activity
import android.content.pm.ActivityInfo
import androidx.core.graphics.ColorUtils
import androidx.core.view.WindowCompat

/** Owns presentation only: no decoder, lifecycle work, preferences, OS rotation lock or playback commands. */
internal class PlayerNavigationWindow(private val activity: Activity) {
    private val orientation = FullscreenOrientation()
    val explicitLandscape: Boolean get() = orientation.isExplicit

    fun toggle() {
        if (orientation.isExplicit) restore()
        else orientation.enter(activity.requestedOrientation, ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE) {
            activity.requestedOrientation = it
        }
    }

    fun restore() {
        orientation.restore(activity.requestedOrientation) { activity.requestedOrientation = it }
    }

    fun homeBarContrast(surface: Int) {
        val darkIcons = ColorUtils.calculateLuminance(surface) > .179
        val bars = WindowCompat.getInsetsController(activity.window, activity.window.decorView)
        bars.isAppearanceLightStatusBars = darkIcons
        bars.isAppearanceLightNavigationBars = darkIcons
    }
}
