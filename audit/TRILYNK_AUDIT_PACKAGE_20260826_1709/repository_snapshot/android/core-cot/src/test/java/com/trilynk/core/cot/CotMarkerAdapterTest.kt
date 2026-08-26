package com.trilynk.core.cot

import com.trilynk.core.model.GeoPoint
import com.trilynk.core.model.Marker
import com.trilynk.core.model.MarkerType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class CotMarkerAdapterTest {
    @Test
    fun markerRoundTripPreservesCoreFields() {
        val marker = Marker(
            id = "trilynk-marker-test",
            name = "Puesto Norte",
            type = MarkerType.OBSERVATION,
            description = "Control visual",
            point = GeoPoint(<REDACTED_COORDINATE>, <REDACTED_COORDINATE>, 31.0, 12.0, 20.0),
            createdAt = Instant.parse("2026-08-11T12:00:00Z"),
            expiresAt = Instant.parse("2026-08-11T13:00:00Z"),
        )

        val parsed = CotMarkerAdapter.fromXml(CotMarkerAdapter.toXml(marker))

        assertEquals(marker.id, parsed.id)
        assertEquals(marker.name, parsed.name)
        assertEquals(marker.type, parsed.type)
        assertEquals(marker.description, parsed.description)
        assertEquals(marker.point.latitude, parsed.point.latitude, 0.0)
        assertEquals(marker.point.longitude, parsed.point.longitude, 0.0)
        assertEquals(marker.expiresAt, parsed.expiresAt)
    }

    @Test
    fun parserRejectsDoctype() {
        val xml = """<!DOCTYPE event [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><event uid="x" type="a-f-G-U-C" time="2026-08-11T12:00:00Z" start="2026-08-11T12:00:00Z" stale="2026-08-11T13:00:00Z"><point lat="0" lon="0"/></event>"""
        val result = runCatching { CotMarkerAdapter.fromXml(xml) }
        assertTrue(result.isFailure)
    }
}
