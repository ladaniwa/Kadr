package app.ladaniwa.kadr

import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.RectF
import android.graphics.drawable.Drawable

/** One stroke family for web navigation. No skip-track or triangle-only URL buttons. */
internal enum class BrowserMark { CLOSE, BACK, FORWARD, RELOAD, ENTER, MORE, SCREEN, SETTINGS, INFO }

internal class BrowserChromeIcon(private val mark:BrowserMark, color:Int, private val pixels:Int) : Drawable() {
    private val ink=Paint(Paint.ANTI_ALIAS_FLAG).apply {
        this.color=color
        style=Paint.Style.STROKE
        strokeWidth=1.8f; strokeCap=Paint.Cap.ROUND; strokeJoin=Paint.Join.ROUND
    }
    private val path=Path()
    private val arc=RectF(4.0f,4.0f,20.0f,20.0f)
    override fun getIntrinsicWidth()=pixels
    override fun getIntrinsicHeight()=pixels
    override fun draw(c:Canvas) {
        val b=bounds
        if (b.isEmpty) return
        val save=c.save()
        c.translate(b.left.toFloat(),b.top.toFloat())
        c.scale(b.width()/24f,b.height()/24f)
        if(isAutoMirrored && layoutDirection==android.view.View.LAYOUT_DIRECTION_RTL) {
            c.translate(24f,0f); c.scale(-1f,1f)
        }
        fun line(x:Float,y:Float,u:Float,v:Float)=c.drawLine(x,y,u,v,ink)
        when(mark) {
            BrowserMark.CLOSE -> { line(6.5f,6.5f,17.5f,17.5f); line(17.5f,6.5f,6.5f,17.5f) }
            BrowserMark.BACK, BrowserMark.FORWARD -> {
                if(mark==BrowserMark.FORWARD) { c.translate(24f,0f); c.scale(-1f,1f) }
                line(4f,12f,20f,12f)
                path.reset(); path.moveTo(11f,5f); path.lineTo(4f,12f); path.lineTo(11f,19f)
                c.drawPath(path,ink)
            }
            BrowserMark.RELOAD -> {
                c.drawArc(arc,36f,284f,false,ink)
                path.reset(); path.moveTo(18.9f,3.6f); path.lineTo(18.9f,8.0f); path.lineTo(14.5f,8f)
                c.drawPath(path,ink)
            }
            BrowserMark.ENTER -> {
                path.reset(); path.moveTo(19f,5f); path.lineTo(19f,11f)
                path.quadTo(19f,15f,15f,15f); path.lineTo(5f,15f)
                path.moveTo(10f,10f); path.lineTo(5f,15f); path.lineTo(10f,20f)
                c.drawPath(path,ink)
            }
            BrowserMark.MORE -> {
                ink.style=Paint.Style.FILL
                for(x in intArrayOf(5,12,19)) c.drawCircle(x.toFloat(),12f,1.6f,ink)
                ink.style=Paint.Style.STROKE
            }
            BrowserMark.SCREEN -> {
                c.drawRoundRect(2f,4f,22f,20f,4f,4f,ink)
                path.reset(); path.moveTo(10f,8.5f); path.lineTo(15.5f,12f)
                path.lineTo(10f,15.5f); path.close()
                ink.style=Paint.Style.FILL; c.drawPath(path,ink); ink.style=Paint.Style.STROKE
            }
            BrowserMark.SETTINGS -> {
                c.drawCircle(12f,12f,3f,ink)
                c.drawCircle(12f,12f,7f,ink)
                val before=c.save()
                repeat(8) { line(12f,2.5f,12f,5f); c.rotate(45f,12f,12f) }
                c.restoreToCount(before)
            }
            BrowserMark.INFO -> {
                c.drawCircle(12f,12f,8.5f,ink)
                line(12f,11.5f,12f,16f)
                ink.style=Paint.Style.FILL; c.drawCircle(12f,8f,1f,ink); ink.style=Paint.Style.STROKE
            }
        }
        c.restoreToCount(save)
    }
    override fun setAlpha(alpha:Int) { ink.alpha=alpha; invalidateSelf() }
    override fun setColorFilter(filter:ColorFilter?) { ink.colorFilter=filter; invalidateSelf() }
    @Deprecated("Drawable opacity is not used for compositing")
    override fun getOpacity()=PixelFormat.TRANSLUCENT
}
