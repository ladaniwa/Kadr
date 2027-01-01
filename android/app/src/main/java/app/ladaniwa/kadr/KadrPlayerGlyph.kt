package app.ladaniwa.kadr

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

internal enum class PlayerIcon { BACK, PLAY, PAUSE, REWIND, FORWARD, MORE, TRACKS, FIT, CROP, LOCK, UNLOCK, PIP, CHECK, CLOSE, SPEED, QUALITY, FULLSCREEN, EXIT_FULLSCREEN }

/** Small original 24-unit transport glyphs; no extended-icons or artwork dependency. */
@Composable
internal fun PlayerGlyph(glyph: PlayerIcon, ink: Color, modifier: Modifier = Modifier) {
    Box(modifier.clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val s = size.minDimension / 24f
            withTransform({ translate((size.width - 24f * s) / 2, (size.height - 24f * s) / 2); scale(s, s, Offset.Zero) }) {
                val stroke = Stroke(1.8f, cap = StrokeCap.Round, join = StrokeJoin.Round)
                fun line(x: Float, y: Float, u: Float, v: Float, weight: Float = 1.8f) =
                    drawLine(ink, Offset(x,y), Offset(u,v), weight, cap = StrokeCap.Round)
                fun path(vararg points: Float, fill: Boolean = false) {
                    val p = Path().apply {
                        moveTo(points[0], points[1])
                        for (i in 2 until points.size step 2) lineTo(points[i], points[i + 1])
                        if (fill) close()
                    }
                    if (fill) drawPath(p, ink) else drawPath(p, ink, style = stroke)
                }
                fun rect(x: Float, y: Float, w: Float, h: Float, radius: Float = 1.4f, filled: Boolean = false) {
                    if (filled) drawRoundRect(ink, Offset(x,y), Size(w,h), CornerRadius(radius))
                    else drawRoundRect(ink, Offset(x,y), Size(w,h), CornerRadius(radius), style = stroke)
                }
                when (glyph) {
                    PlayerIcon.BACK -> { path(14.8f,4.8f,7.5f,12f,14.8f,19.2f) }
                    PlayerIcon.CLOSE -> { line(6f,6f,18f,18f); line(18f,6f,6f,18f) }
                    PlayerIcon.PLAY -> path(7.4f,3.8f,20.2f,12f,7.4f,20.2f,fill = true)
                    PlayerIcon.PAUSE -> { rect(6f,4f,4f,16f,1.1f,true); rect(14f,4f,4f,16f,1.1f,true) }
                    PlayerIcon.REWIND, PlayerIcon.FORWARD -> {
                        val rewind = glyph == PlayerIcon.REWIND
                        drawArc(ink, if (rewind) -97f else -83f, if (rewind) 307f else -307f,
                            false, Offset(3.1f,4.2f), Size(17.8f,17.4f), style = stroke)
                        if (rewind) path(11.3f,1.2f,8f,4.3f,11.5f,7.1f)
                        else path(12.7f,1.2f,16f,4.3f,12.5f,7.1f)
                        // Integral marking instead of scaled UI text: won't disappear at high system fontScale.
                        path(6.6f,11.6f,8.2f,10.5f,8.2f,15.6f)
                        rect(11.5f,10.5f,4.1f,5.2f,1.7f)
                    }
                    PlayerIcon.MORE -> for (x in listOf(5f,12f,19f)) drawCircle(ink, 1.7f, Offset(x,12f))
                    PlayerIcon.TRACKS -> {
                        rect(2.4f,4.5f,19.2f,15f,3f)
                        line(6f,10.4f,10f,10.4f,1.55f); line(13f,10.4f,18f,10.4f,1.55f)
                        line(6f,14f,17.7f,14f,1.55f)
                    }
                    PlayerIcon.FULLSCREEN -> {
                        path(3.5f,9f,3.5f,4.5f,8f,4.5f); path(16f,4.5f,20.5f,4.5f,20.5f,9f)
                        path(3.5f,15f,3.5f,19.5f,8f,19.5f); path(16f,19.5f,20.5f,19.5f,20.5f,15f)
                    }
                    PlayerIcon.EXIT_FULLSCREEN -> {
                        path(3.5f,9f,8f,9f,8f,4.5f); path(16f,4.5f,16f,9f,20.5f,9f)
                        path(3.5f,15f,8f,15f,8f,19.5f); path(16f,19.5f,16f,15f,20.5f,15f)
                    }
                    PlayerIcon.QUALITY -> {
                        rect(2.6f,4.4f,18.8f,15.2f,2.5f)
                        line(7.4f,14.9f,7.4f,13.0f); line(12f,14.9f,12f,10.4f); line(16.6f,14.9f,16.6f,7.9f)
                    }
                    PlayerIcon.FIT, PlayerIcon.CROP -> {
                        path(8f,3.6f,3.6f,3.6f,3.6f,8f); path(16f,3.6f,20.4f,3.6f,20.4f,8f)
                        path(3.6f,16f,3.6f,20.4f,8f,20.4f); path(16f,20.4f,20.4f,20.4f,20.4f,16f)
                        if (glyph == PlayerIcon.FIT) rect(7f,8.5f,10f,7f,.8f)
                        else { line(8f,16f,16f,8f); path(11.7f,8f,16f,8f,16f,12.3f) }
                    }
                    PlayerIcon.LOCK, PlayerIcon.UNLOCK -> {
                        rect(4.9f,10.6f,14.2f,10.2f,2.1f)
                        if (glyph == PlayerIcon.LOCK) {
                            drawArc(ink,180f,180f,false,Offset(8f,2.9f),Size(8f,8f),style=stroke)
                            line(8f,6.9f,8f,10.4f); line(16f,6.9f,16f,10.4f)
                        } else {
                            drawArc(ink,180f,179f,false,Offset(11f,2.4f),Size(8f,8f),style=stroke)
                            line(11f,6.4f,11f,10.3f)
                        }
                        drawCircle(ink,1.2f,Offset(12f,15.2f))
                    }
                    PlayerIcon.PIP -> { rect(2.7f,4.5f,18.6f,15f,2f); rect(11.7f,11.2f,7.1f,5.1f,.7f,true) }
                    PlayerIcon.CHECK -> path(4.4f,12.4f,9.6f,17.5f,19.6f,6.9f)
                    PlayerIcon.SPEED -> {
                        drawArc(ink,145f,250f,false,Offset(2.5f,4.2f),Size(19f,19f),style=stroke)
                        line(12f,13.3f,17f,8.1f); drawCircle(ink,1.5f,Offset(12f,13.3f))
                    }
                }
            }
        }
    }
}

@Composable
internal fun PlayerIconButton(icon: PlayerIcon, label: String, tag: String, onClick: () -> Unit,
    enabled: Boolean = true, glass: Boolean = false, primary: Boolean = false, compact: Boolean = false) {
    val outer = if (primary) (if (compact) 56.dp else 68.dp) else 48.dp
    val center = if (primary) outer else if (glass) 44.dp else 38.dp
    val ink = if (enabled) PlayerInk else PlayerInk.copy(alpha = .46f)
    Box(Modifier.size(outer).clip(CircleShape)
        .then(if (LocalChromeInteractive.current) Modifier.clickable(enabled = enabled, role = Role.Button, onClick = onClick) else Modifier)
        .testTag(tag).semantics { contentDescription = label }, contentAlignment = Alignment.Center) {
        Box(Modifier.size(center).clip(CircleShape)
            .then(if (glass) Modifier.background(if (primary) Color(0xD22A2729) else PlayerGlass) else Modifier)
            .then(if (primary) Modifier.border(1.dp, PlayerInk.copy(alpha = .45f), CircleShape) else Modifier),
            contentAlignment = Alignment.Center) {
            PlayerGlyph(icon, ink, Modifier.size(if (primary) 29.dp else 23.dp))
        }
    }
}
