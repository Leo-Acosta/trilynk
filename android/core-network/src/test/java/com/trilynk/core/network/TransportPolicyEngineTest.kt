package com.trilynk.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class TransportPolicyEngineTest {
    private val engine = TransportPolicyEngine()
    private val transports = SimulatedTransports.defaults(Instant.parse("2026-08-11T12:00:00Z"))

    @Test
    fun loraRejectsAudioAndVideo() {
        val lora = transports.first { it.type == TransportType.LORA }
        assertFalse(engine.supports(lora, MessagePriority.P3_AUDIO))
        assertFalse(engine.supports(lora, MessagePriority.P4_VIDEO))
    }

    @Test
    fun operationalCotUsesIpRoute() {
        val envelope = MessageEnvelope(
            payload = "<event/>",
            contentType = "application/cot+xml",
            priority = MessagePriority.P2_OPERATIONAL,
            createdAt = Instant.parse("2026-08-11T12:00:00Z"),
            expiresAt = Instant.parse("2026-08-11T13:00:00Z"),
        )

        val selected = engine.selectTransport(envelope, transports)

        assertEquals(TransportType.HALOW_IP, selected?.type)
        assertTrue(selected?.id == "halow-ip")
    }
}
