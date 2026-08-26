package com.trilynk.module.location

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class FieldLocationPolicyTest {
    private val now = 100_000L

    @Test fun `reading transitions through live stale and lost`() {
        val base = reading(capturedAt = now)
        assertEquals(FieldLocationStatus.LIVE, FieldLocationPolicy.evaluate(base, now).status)
        assertEquals(FieldLocationStatus.STALE, FieldLocationPolicy.evaluate(base, now + 10_000).status)
        assertEquals(FieldLocationStatus.LOST, FieldLocationPolicy.evaluate(base, now + 30_000).status)
    }

    @Test fun `low accuracy is degraded`() {
        assertEquals(FieldLocationStatus.DEGRADED, FieldLocationPolicy.evaluate(reading(now, 140f), now).status)
    }

    @Test fun `invalid and future readings are rejected`() {
        assertFalse(FieldLocationPolicy.validCoordinates(91.0, -58.0))
        assertEquals(FieldLocationStatus.ERROR, FieldLocationPolicy.evaluate(reading(now + 3_000), now).status)
    }

    private fun reading(capturedAt: Long, accuracy: Float = 5f) = FieldLocationReading(
        latitude = <REDACTED_COORDINATE>,
        longitude = <REDACTED_COORDINATE>,
        accuracyMeters = accuracy,
        altitudeMeters = null,
        speedMetersPerSecond = null,
        bearingDegrees = null,
        capturedAtMillis = capturedAt,
        source = "GPS",
    )
}
