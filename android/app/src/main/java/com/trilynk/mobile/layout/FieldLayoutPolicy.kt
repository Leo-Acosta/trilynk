package com.trilynk.mobile.layout

enum class FieldLayoutMode {
    PHONE_PORTRAIT,
    PHONE_LANDSCAPE,
    TABLET,
}

data class FieldLayoutSpec(
    val mode: FieldLayoutMode,
    val compactHeader: Boolean,
    val showNavigationRail: Boolean,
    val showContextPanel: Boolean,
)

object FieldLayoutPolicy {
    fun resolve(widthDp: Int, heightDp: Int): FieldLayoutSpec {
        require(widthDp > 0 && heightDp > 0) { "viewport dimensions must be positive" }
        val mode = when {
            widthDp >= 840 -> FieldLayoutMode.TABLET
            widthDp > heightDp -> FieldLayoutMode.PHONE_LANDSCAPE
            else -> FieldLayoutMode.PHONE_PORTRAIT
        }
        return FieldLayoutSpec(
            mode = mode,
            compactHeader = mode != FieldLayoutMode.TABLET,
            showNavigationRail = mode == FieldLayoutMode.TABLET,
            showContextPanel = mode == FieldLayoutMode.TABLET,
        )
    }
}
