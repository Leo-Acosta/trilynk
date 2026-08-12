package com.trilynk.core.network

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class MessageEnvelopeTest {
    @Test
    fun envelopeReportsExpiration() {
        val envelope = MessageEnvelope(
            payload = "payload",
            contentType = "text/plain",
            priority = MessagePriority.P1_POSITION,
            createdAt = Instant.parse("2026-08-11T12:00:00Z"),
            expiresAt = Instant.parse("2026-08-11T12:01:00Z"),
        )

        assertFalse(envelope.isExpired(Instant.parse("2026-08-11T12:00:59Z")))
        assertTrue(envelope.isExpired(Instant.parse("2026-08-11T12:01:00Z")))
    }
}
