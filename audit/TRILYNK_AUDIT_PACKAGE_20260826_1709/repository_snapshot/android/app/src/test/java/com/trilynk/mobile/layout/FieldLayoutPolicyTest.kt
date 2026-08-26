package com.trilynk.mobile.layout

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FieldLayoutPolicyTest {
    @Test
    fun phonePortraitKeepsContextOutOfPrimaryViewport() {
        val spec = FieldLayoutPolicy.resolve(widthDp = 412, heightDp = 915)

        assertEquals(FieldLayoutMode.PHONE_PORTRAIT, spec.mode)
        assertTrue(spec.compactHeader)
        assertFalse(spec.showNavigationRail)
        assertFalse(spec.showContextPanel)
    }

    @Test
    fun phoneLandscapePreservesMapFirstLayout() {
        val spec = FieldLayoutPolicy.resolve(widthDp = 780, heightDp = 412)

        assertEquals(FieldLayoutMode.PHONE_LANDSCAPE, spec.mode)
        assertTrue(spec.compactHeader)
        assertFalse(spec.showContextPanel)
    }

    @Test
    fun tabletExposesRailAndContextPanel() {
        val spec = FieldLayoutPolicy.resolve(widthDp = 1024, heightDp = 768)

        assertEquals(FieldLayoutMode.TABLET, spec.mode)
        assertTrue(spec.showNavigationRail)
        assertTrue(spec.showContextPanel)
    }
}
