package com.trilynk.core.ui

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

object TrilynkColors {
    val Background = Color(0xFF080C0F)
    val Rail = Color(0xFF0B1116)
    val Surface = Color(0xFF10161A)
    val ActivePanel = Color(0xFF092A3A)
    val Outline = Color(0xFF3A4852)
    val Primary = Color(0xFF17B8F2)
    val Success = Color(0xFF6FCB18)
    val Warning = Color(0xFFFF9800)
    val Danger = Color(0xFFD92C22)
    val Backhaul = Color(0xFF8C6BEA)
    val Muted = Color(0xFFAEB8BE)

    val Graphite = Background
    val Panel = Surface
    val Cyan = Primary
    val Amber = Warning
    val Violet = Backhaul
    val Green = Success
    val Red = Danger
}

private val Scheme: ColorScheme = darkColorScheme(
    primary = TrilynkColors.Cyan,
    secondary = TrilynkColors.Amber,
    tertiary = TrilynkColors.Violet,
    background = TrilynkColors.Background,
    surface = TrilynkColors.Surface,
    error = TrilynkColors.Danger,
)

@Composable
fun TrilynkTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = Scheme,
        content = content,
    )
}
