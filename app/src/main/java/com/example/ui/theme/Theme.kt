package com.example.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp

private val LightColorScheme = lightColorScheme(
    primary = RoyalBlue,
    onPrimary = PureWhite,
    primaryContainer = RoyalBlueContainer,
    onPrimaryContainer = DeepNavy,
    secondary = DeepNavy,
    onSecondary = PureWhite,
    secondaryContainer = SurfaceVariantLight,
    onSecondaryContainer = DeepNavy,
    tertiary = YemeniRed,
    onTertiary = PureWhite,
    tertiaryContainer = YemeniRedContainer,
    onTertiaryContainer = YemeniRed,
    background = IceSurface,
    onBackground = TextPrimaryLight,
    surface = CardSurfaceLight,
    onSurface = TextPrimaryLight,
    surfaceVariant = SurfaceVariantLight,
    onSurfaceVariant = TextSecondaryLight,
    outline = OutlineLight,
    error = YemeniRed,
    onError = PureWhite,
    errorContainer = YemeniRedContainer,
    onErrorContainer = YemeniRed
)

private val DarkColorScheme = darkColorScheme(
    primary = RoyalBlueBright,
    onPrimary = MidnightNavy,
    primaryContainer = DeepRoyalContainer,
    onPrimaryContainer = PureWhite,
    secondary = RoyalBlueContainer,
    onSecondary = DeepNavy,
    secondaryContainer = DarkSurfaceElevated,
    onSecondaryContainer = TextPrimaryDark,
    tertiary = YemeniRedLight,
    onTertiary = MidnightNavy,
    tertiaryContainer = YemeniRedDarkContainer,
    onTertiaryContainer = PureWhite,
    background = DarkBackground,
    onBackground = TextPrimaryDark,
    surface = DarkSurface,
    onSurface = TextPrimaryDark,
    surfaceVariant = DarkSurfaceElevated,
    onSurfaceVariant = TextSecondaryDark,
    outline = DarkOutline,
    error = YemeniRedLight,
    onError = MidnightNavy,
    errorContainer = YemeniRedDarkContainer,
    onErrorContainer = PureWhite
)

val AlHudhoriShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(16.dp),
    large = RoundedCornerShape(22.dp),
    extraLarge = RoundedCornerShape(28.dp)
)

@Composable
fun AlHudhoriTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = AlHudhoriTypography,
            shapes = AlHudhoriShapes,
            content = content
        )
    }
}
