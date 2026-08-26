package com.trilynk.core.maps

import com.trilynk.core.model.GeoPoint
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineMapPolicyTest {
    private val policy = OfflineMapPolicy(maxRegionAreaDegrees = 4.0, maxZoom = 16.0)

    @Test
    fun acceptsSmallOfflineRegion() {
        val result = policy.validate(
            OfflineMapRegion(
                id = "ba-small",
                name = "Buenos Aires centro",
                southWest = GeoPoint(-34.7, -58.5),
                northEast = GeoPoint(-34.5, -58.3),
                minZoom = 8.0,
                maxZoom = 15.0,
            ),
        )

        assertTrue(result is OfflineMapPolicyResult.Accepted)
    }

    @Test
    fun rejectsExcessiveZoom() {
        val result = policy.validate(
            OfflineMapRegion(
                id = "too-deep",
                name = "Zoom excesivo",
                southWest = GeoPoint(-34.7, -58.5),
                northEast = GeoPoint(-34.5, -58.3),
                minZoom = 8.0,
                maxZoom = 18.0,
            ),
        )

        assertTrue(result is OfflineMapPolicyResult.Rejected)
    }
}
