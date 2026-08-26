package com.trilynk.core.network

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class LoraCapabilityPolicyTest {
    @Test
    fun allowsEmergencySmallPayload() {
        val envelope = envelope(priority = MessagePriority.P0_EMERGENCY, payload = "SOS")

        assertTrue(LoraCapabilityPolicy.canSend(envelope))
    }

    @Test
    fun rejectsAudioVideoFilesAndControl() {
        assertFalse(LoraCapabilityPolicy.canSend(envelope(priority = MessagePriority.P3_AUDIO, contentType = "audio/opus")))
        assertFalse(LoraCapabilityPolicy.canSend(envelope(priority = MessagePriority.P4_VIDEO, contentType = "video/h264")))
        assertFalse(LoraCapabilityPolicy.canSend(envelope(priority = MessagePriority.P2_OPERATIONAL, contentType = "application/octet-stream")))
        assertFalse(LoraCapabilityPolicy.canSend(envelope(priority = MessagePriority.P5_CONTROL)))
    }

    private fun envelope(
        priority: MessagePriority,
        contentType: String = "text/plain",
        payload: String = "payload",
    ): MessageEnvelope = MessageEnvelope(
        payload = payload,
        contentType = contentType,
        priority = priority,
        createdAt = Instant.parse("2026-08-11T12:00:00Z"),
        expiresAt = Instant.parse("2026-08-11T12:01:00Z"),
    )
}
