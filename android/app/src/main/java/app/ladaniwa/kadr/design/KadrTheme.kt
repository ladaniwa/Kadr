package app.ladaniwa.kadr.design

import android.content.Context
import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// Projector amber, slate, and blue dusk. Dynamic color replaces the entire
// scheme on Android 12+ rather than mixing a wallpaper color with fixed ink.
private val ProjectorDay = lightColorScheme(
    primary = Color(0xFF894628),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFFFDBC9),
    onPrimaryContainer = Color(0xFF371708),
    inversePrimary = Color(0xFFFFB68D),
    secondary = Color(0xFF545B79),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFDDE1FF),
    onSecondaryContainer = Color(0xFF171B32),
    tertiary = Color(0xFF37665E),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFBAECE0),
    onTertiaryContainer = Color(0xFF09261F),
    error = Color(0xFFAA302B),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFFDAD5),
    onErrorContainer = Color(0xFF410003),
    background = Color(0xFFFBF8FA),
    onBackground = Color(0xFF1C1B21),
    surface = Color(0xFFFBF8FA),
    onSurface = Color(0xFF1C1B21),
    surfaceVariant = Color(0xFFE9E2E2),
    onSurfaceVariant = Color(0xFF4F494A),
    inverseSurface = Color(0xFF302F36),
    inverseOnSurface = Color(0xFFF7F1F4),
    outline = Color(0xFF766F71),
    outlineVariant = Color(0xFFCEC5C7),
    surfaceDim = Color(0xFFDED8DB),
    surfaceBright = Color(0xFFFBF8FA),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFF6F2F4),
    surfaceContainer = Color(0xFFF0ECEF),
    surfaceContainerHigh = Color(0xFFEBE7EB),
    surfaceContainerHighest = Color(0xFFE5E1E5),
)

private val ProjectorNight = darkColorScheme(
    primary = Color(0xFFFFB68D),
    onPrimary = Color(0xFF50270E),
    primaryContainer = Color(0xFF66371F),
    onPrimaryContainer = Color(0xFFFFE2CF),
    inversePrimary = Color(0xFF894628),
    secondary = Color(0xFFBAC3EC),
    onSecondary = Color(0xFF252C49),
    secondaryContainer = Color(0xFF3C4464),
    onSecondaryContainer = Color(0xFFE1E4FF),
    tertiary = Color(0xFF9ED0C2),
    onTertiary = Color(0xFF14372F),
    tertiaryContainer = Color(0xFF2F4F47),
    onTertiaryContainer = Color(0xFFBDEADF),
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF680006),
    errorContainer = Color(0xFF722323),
    onErrorContainer = Color(0xFFFFDAD5),
    background = Color(0xFF101219),
    onBackground = Color(0xFFF2EFF5),
    surface = Color(0xFF101219),
    onSurface = Color(0xFFF2EFF5),
    surfaceVariant = Color(0xFF42414C),
    onSurfaceVariant = Color(0xFFCDC9D2),
    inverseSurface = Color(0xFFE5E1E9),
    inverseOnSurface = Color(0xFF2B2A32),
    outline = Color(0xFF96909B),
    outlineVariant = Color(0xFF48454F),
    surfaceDim = Color(0xFF101219),
    surfaceBright = Color(0xFF373942),
    surfaceContainerLowest = Color(0xFF0B0D13),
    surfaceContainerLow = Color(0xFF191B23),
    surfaceContainer = Color(0xFF20222B),
    surfaceContainerHigh = Color(0xFF292C35),
    surfaceContainerHighest = Color(0xFF33343E),
)

private val KadrShapes = Shapes(
    extraSmall = RoundedCornerShape(6.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(18.dp),
    large = RoundedCornerShape(26.dp),
    extraLarge = RoundedCornerShape(32.dp),
)

private val KadrType = Typography().let { base ->
    base.copy(
        headlineLarge = base.headlineLarge.copy(fontWeight = FontWeight.Bold, letterSpacing = (-0.6).sp),
        headlineMedium = base.headlineMedium.copy(fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp),
        headlineSmall = base.headlineSmall.copy(fontWeight = FontWeight.SemiBold),
        titleLarge = base.titleLarge.copy(fontWeight = FontWeight.SemiBold),
        labelLarge = base.labelLarge.copy(fontWeight = FontWeight.SemiBold),
    )
}

/** The native browser can use the same tonal roles as the Compose shell. */
internal fun kadrColorScheme(context:Context,darkTheme:Boolean,dynamicColor:Boolean=true):ColorScheme = when {
    dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ->
        if(darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
    darkTheme -> ProjectorNight
    else -> ProjectorDay
}

/** System theme by default. No forced locale, font, font scale, or motion override. */
@Composable
internal fun KadrTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = true,
    content: @Composable () -> Unit,
) {
    val context = LocalContext.current
    val colors = kadrColorScheme(context,darkTheme,dynamicColor)
    MaterialTheme(colorScheme = colors, typography = KadrType, shapes = KadrShapes, content = content)
}
