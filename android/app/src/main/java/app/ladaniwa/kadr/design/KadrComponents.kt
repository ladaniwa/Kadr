package app.ladaniwa.kadr.design

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

@Composable
internal fun KadrSectionTitle(text: String, modifier: Modifier = Modifier) {
    Text(
        text = text,
        modifier = modifier.semantics { heading() },
        style = MaterialTheme.typography.titleLarge,
        color = MaterialTheme.colorScheme.onSurface,
    )
}

/** A single, non-clickable feature. Only its explicit actions are interactive. */
@Composable
internal fun KadrFeatureCard(
    eyebrow: String,
    title: String,
    modifier: Modifier = Modifier,
    supportingText: String? = null,
    artwork: (@Composable () -> Unit)? = null,
    actions: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val colors = MaterialTheme.colorScheme
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(topStart = 30.dp, topEnd = 10.dp, bottomEnd = 30.dp, bottomStart = 30.dp),
        color = colors.primaryContainer,
        contentColor = colors.onPrimaryContainer,
    ) {
        Column {
            artwork?.invoke()
            BoxWithConstraints {
                val compact = maxWidth < 280.dp
                val showFrames = !compact && LocalDensity.current.fontScale < 1.5f
                Column(Modifier.fillMaxWidth().padding(if (compact) 16.dp else 22.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text(eyebrow, modifier = Modifier.weight(1f), style = MaterialTheme.typography.labelLarge)
                        if (showFrames) FrameMark()
                    }
                    Spacer(Modifier.height(12.dp))
                    Text(
                        title,
                        modifier = Modifier.semantics { heading() },
                        style = if (compact) MaterialTheme.typography.headlineMedium else MaterialTheme.typography.headlineLarge,
                    )
                    if (!supportingText.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Text(supportingText, style = MaterialTheme.typography.bodyLarge)
                    }
                    if (actions != null) {
                        Spacer(Modifier.height(16.dp))
                        actions()
                    }
                }
            }
        }
    }
}

/** A decorative sequence of three offset film frames; intentionally silent for TalkBack. */
@Composable
private fun FrameMark() {
    val ink = MaterialTheme.colorScheme.onPrimaryContainer
    val tint = MaterialTheme.colorScheme.primaryContainer
    Canvas(Modifier.size(width = 54.dp, height = 32.dp)) {
        val step = 7.dp.toPx()
        val frame = Size(size.width - 2 * step - 3.dp.toPx(), size.height - 11.dp.toPx())
        val radius = CornerRadius(4.dp.toPx())
        val stroke = Stroke(1.5.dp.toPx())
        repeat(3) { i ->
            val corner = Offset(1.dp.toPx() + i * step, 1.dp.toPx() + i * 4.dp.toPx())
            drawRoundRect(tint, corner, frame, radius)
            drawRoundRect(ink, corner, frame, radius, style = stroke)
        }
    }
}

/** Labels wrap and grow at large font scales, rather than clipping to a fixed button height. */
@Composable
internal fun KadrPrimaryAction(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    Button(
        onClick = onClick,
        modifier = modifier.heightIn(min = 52.dp),
        enabled = enabled,
        shape = CircleShape,
        contentPadding = PaddingValues(horizontal = 24.dp, vertical = 12.dp),
    ) {
        Text(label, style = MaterialTheme.typography.labelLarge)
    }
}
