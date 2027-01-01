package app.ladaniwa.kadr

import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.accessibility.CaptioningManager
import android.widget.FrameLayout
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.CaptionStyleCompat
import androidx.media3.ui.SubtitleView
import kotlin.math.roundToInt

internal enum class CaptionChromePart { Header, Transport, Timeline }
internal data class CaptionChromeArea(val part:CaptionChromePart,val rect:SubtitleGeometry.Rect,
                                     val width:Int,val height:Int)

/** Owns subtitle presentation only; Media3 still owns cue decoding, timing and selection. */
@androidx.annotation.OptIn(markerClass=[UnstableApi::class])
internal class PlayerSubtitleSurface(private val deck:FrameLayout,private val subtitles:SubtitleView) {
    private val manager=subtitles.context.getSystemService(CaptioningManager::class.java)
    private val obstructions=mutableMapOf<CaptionChromePart,SubtitleGeometry.Rect>()
    private var chromeWidth=0
    private var chromeHeight=0
    private var surfaceWidth=0
    private var surfaceHeight=0
    private var showChrome=false
    private var lastSizePx=Float.NaN
    private var disposed=false
    private val preferences=object:CaptioningManager.CaptioningChangeListener() {
        override fun onEnabledChanged(enabled:Boolean)=refreshPreferences()
        override fun onFontScaleChanged(fontScale:Float)=refreshPreferences()
        override fun onUserStyleChanged(userStyle:CaptioningManager.CaptionStyle)=refreshPreferences()
    }

    init {
        // Font-size spans may otherwise override both our viewport bound and the
        // user's caption size. Keep the remaining authored cue styling/positioning.
        subtitles.setApplyEmbeddedFontSizes(false)
        subtitles.setBottomPaddingFraction(.05f)
        subtitles.clipChildren=true
        subtitles.clipToPadding=true
        manager?.addCaptioningChangeListener(preferences)
        ViewCompat.setOnApplyWindowInsetsListener(subtitles) { _,insets ->
            update(insets)
            insets // Other window consumers (including the Compose sibling) retain their insets.
        }
        refreshPreferences()
    }

    fun dispose() {
        if(disposed) return
        disposed=true
        manager?.removeCaptioningChangeListener(preferences)
        ViewCompat.setOnApplyWindowInsetsListener(subtitles,null)
    }

    private fun refreshPreferences() {
        if(disposed) return
        // System default style still applies when Kadr selects a track explicitly,
        // even if the OS-wide "Show captions" switch is off.
        subtitles.setStyle(manager?.userStyle?.let(CaptionStyleCompat::createFromCaptionStyle)
            ?: CaptionStyleCompat.DEFAULT)
        update()
    }

    fun reset() {
        obstructions.clear()
        chromeWidth=0
        chromeHeight=0
        surfaceWidth=0
        surfaceHeight=0
        showChrome=false
        update()
    }

    /** MainActivity computed these exact dimensions for its SurfaceView (fit or crop). */
    fun fit(width:Int,height:Int,chromeVisible:Boolean) {
        surfaceWidth=width
        surfaceHeight=height
        showChrome=chromeVisible
        if(!showChrome || chromeWidth!=deck.width || chromeHeight!=deck.height) obstructions.clear()
        update()
    }

    /** Actual Compose control regions, in the same local pixel coordinates as the deck. */
    fun chrome(area:CaptionChromeArea?) {
        if(disposed || !showChrome) return
        if(area==null) {
            obstructions.clear()
        } else {
            // Ignore delayed callbacks from an old orientation/window size.
            if(area.width!=deck.width || area.height!=deck.height) return
            if(chromeWidth!=area.width || chromeHeight!=area.height) obstructions.clear()
            chromeWidth=area.width
            chromeHeight=area.height
            if(obstructions.put(area.part,area.rect)==area.rect) return
        }
        update()
    }

    private fun update(window:WindowInsetsCompat?=ViewCompat.getRootWindowInsets(deck)) {
        if(disposed) return
        val movie=SubtitleGeometry.visibleVideo(deck.width,deck.height,surfaceWidth,surfaceHeight)
        val insets=window?.getInsets(WindowInsetsCompat.Type.systemBars() or
            WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.mandatorySystemGestures())
        val safe=SubtitleGeometry.Rect(insets?.left ?: 0,insets?.top ?: 0,
            deck.width-(insets?.right ?: 0),deck.height-(insets?.bottom ?: 0))
        val metric=subtitles.resources.displayMetrics
        val base=SubtitleGeometry.baseTextSp(movie,metric.density)
        val captionScale=manager?.fontScale?.takeIf { it.isFinite() && it>0 } ?: 1f
        // Android's SP conversion honors font scaling (including API 34+ nonlinear fonts).
        val desired=TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP,
            (base*captionScale).coerceAtMost(256f),metric)
        val lane=SubtitleGeometry.captionLane(movie,safe,obstructions.values.toList(),
            desired,(4*metric.density).roundToInt())
        val size=SubtitleGeometry.textSizePx(lane,desired)
        val display=size>0f && !lane.isEmpty()
        // INVISIBLE (rather than GONE) keeps native insets flowing when a narrow
        // window temporarily has no usable caption space while controls are visible.
        val visibility=if(display) View.VISIBLE else View.INVISIBLE
        if(subtitles.visibility!=visibility) subtitles.visibility=visibility
        val old=subtitles.layoutParams as? FrameLayout.LayoutParams
        val w=lane.width().coerceAtLeast(1)
        val h=lane.height().coerceAtLeast(1)
        if(old==null || old.width!=w || old.height!=h || old.leftMargin!=lane.left ||
            old.topMargin!=lane.top || old.gravity!=(Gravity.TOP or Gravity.LEFT)) {
            subtitles.layoutParams=FrameLayout.LayoutParams(w,h,Gravity.TOP or Gravity.LEFT).apply {
                leftMargin=lane.left
                topMargin=lane.top
            }
        }
        if(display && size!=lastSizePx) {
            lastSizePx=size
            subtitles.setFixedTextSize(TypedValue.COMPLEX_UNIT_PX,size)
        }
    }
}
