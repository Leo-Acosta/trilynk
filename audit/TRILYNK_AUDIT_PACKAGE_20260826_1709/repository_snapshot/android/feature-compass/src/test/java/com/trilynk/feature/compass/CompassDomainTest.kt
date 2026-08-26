package com.trilynk.feature.compass

import com.trilynk.core.model.GeoPoint
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CompassDomainTest {
    @Test
    fun normalizesHeadingIntoZeroToThreeSixty() {
        assertEquals(350f, CompassMath.normalizeDegrees(-10f), 0.001f)
        assertEquals(0f, CompassMath.normalizeDegrees(360f), 0.001f)
        assertEquals(5f, CompassMath.normalizeDegrees(725f), 0.001f)
    }

    @Test
    fun circularFilterHandlesThreeFiveNineZeroCrossing() {
        val filter = CircularHeadingFilter(maxSamples = 4)
        filter.add(359f)
        filter.add(0f)
        filter.add(1f)
        val filtered = filter.add(2f)

        assertTrue(filtered < 5f || filtered > 355f)
    }

    @Test
    fun appliesDeclinationAndWraps() {
        assertEquals(2f, CompassMath.applyDeclination(358f, 4f), 0.001f)
    }

    @Test
    fun calculatesBearingAndDistance() {
        val from = GeoPoint(<REDACTED_COORDINATE>, <REDACTED_COORDINATE>)
        val to = GeoPoint(<REDACTED_COORDINATE>, <REDACTED_COORDINATE>)
        val target = targetBearing(from, to)

        assertTrue(target.bearingDegrees in 180f..270f)
        assertTrue(target.distanceMeters > 900.0)
    }

    @Test
    fun entitlementRequiredStateWins() {
        val reading = CompassReading(
            headingDegrees = 10f,
            pitchDegrees = 0f,
            rollDegrees = 0f,
            accuracyDegrees = null,
            northReference = NorthReference.MAGNETIC,
            declinationDegrees = null,
            state = CompassState.ACTIVE_OPTIMAL,
            sourceLabel = "TEST",
            capturedAtMillis = 1000,
        )

        assertEquals(
            CompassState.ENTITLEMENT_REQUIRED,
            compassStateFor(FakeEntitlementProvider(enabled = false), reading, nowMillis = 1001),
        )
    }

    @Test
    fun staleReadingIsReported() {
        val reading = CompassReading(
            headingDegrees = 10f,
            pitchDegrees = 0f,
            rollDegrees = 0f,
            accuracyDegrees = null,
            northReference = NorthReference.MAGNETIC,
            declinationDegrees = null,
            state = CompassState.ACTIVE_OPTIMAL,
            sourceLabel = "TEST",
            capturedAtMillis = 1000,
        )

        assertEquals(
            CompassState.STALE_DATA,
            compassStateFor(FakeEntitlementProvider(enabled = true), reading, nowMillis = 5000),
        )
    }
}
