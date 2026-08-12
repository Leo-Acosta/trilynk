package com.trilynk.core.network

import com.trilynk.core.model.GeoPoint
import java.time.Instant

const val LORA_MAX_PAYLOAD_BYTES: Int = 180

enum class LoraMessageKind {
    SOS,
    POSITION,
    ALERT,
    ACK,
    TELEMETRY,
}

data class LoraCompactMessage(
    val kind: LoraMessageKind,
    val id: String,
    val timestamp: Instant,
    val point: GeoPoint? = null,
    val text: String? = null,
    val ackRef: String? = null,
) {
    init {
        require(id.length in 1..48) { "LoRa id must be 1-48 chars" }
        require(text == null || text.length <= 48) { "LoRa text must be <= 48 chars" }
        if (kind == LoraMessageKind.ACK) {
            require(!ackRef.isNullOrBlank()) { "ACK requires ackRef" }
        } else {
            require(point != null) { "$kind requires point" }
        }
    }
}

object LoraCapabilityPolicy {
    fun canSend(envelope: MessageEnvelope): Boolean {
        if (envelope.priority == MessagePriority.P3_AUDIO) return false
        if (envelope.priority == MessagePriority.P4_VIDEO) return false
        if (envelope.priority == MessagePriority.P5_CONTROL) return false
        if (envelope.contentType.startsWith("audio/")) return false
        if (envelope.contentType.startsWith("video/")) return false
        if (envelope.contentType.startsWith("image/")) return false
        if (envelope.contentType == "application/octet-stream") return false
        if (envelope.payload.encodeToByteArray().size > LORA_MAX_PAYLOAD_BYTES) return false
        return envelope.priority == MessagePriority.P0_EMERGENCY ||
            envelope.priority == MessagePriority.P1_POSITION
    }
}
