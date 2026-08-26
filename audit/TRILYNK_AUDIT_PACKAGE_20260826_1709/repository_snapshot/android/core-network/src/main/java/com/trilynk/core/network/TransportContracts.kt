package com.trilynk.core.network

import java.time.Instant
import java.util.UUID

enum class TransportType { HALOW_IP, LORA, BACKHAUL }
enum class TransportStatus { AVAILABLE, DEGRADED, UNAVAILABLE }
enum class SecurityLevel { NONE, LINK_LOCAL, AUTHENTICATED, AUTHENTICATED_ENCRYPTED }
enum class EnergyCost { LOW, MEDIUM, HIGH }
enum class MessagePriority { P0_EMERGENCY, P1_POSITION, P2_OPERATIONAL, P3_AUDIO, P4_VIDEO, P5_CONTROL }

data class TransportCapabilities(
    val canSendMessages: Boolean,
    val canSendFiles: Boolean,
    val canSendAudio: Boolean,
    val canSendVideo: Boolean,
    val canSendSensitiveCommands: Boolean,
)

data class TransportState(
    val id: String,
    val type: TransportType,
    val status: TransportStatus,
    val estimatedBandwidthBps: Long,
    val estimatedLatencyMs: Long,
    val capabilities: TransportCapabilities,
    val securityLevel: SecurityLevel,
    val energyCost: EnergyCost,
    val lastCheckedAt: Instant,
) {
    val isAvailable: Boolean get() = status != TransportStatus.UNAVAILABLE
}

data class MessageEnvelope(
    val id: String = "trilynk-msg-${UUID.randomUUID()}",
    val payload: String,
    val contentType: String,
    val priority: MessagePriority,
    val createdAt: Instant,
    val expiresAt: Instant,
) {
    init {
        require(payload.isNotBlank()) { "message payload cannot be blank" }
        require(expiresAt.isAfter(createdAt)) { "message expiresAt must be after createdAt" }
    }

    fun isExpired(at: Instant): Boolean = !expiresAt.isAfter(at)
}

data class DeliveryReceipt(
    val envelopeId: String,
    val transportId: String,
    val accepted: Boolean,
    val detail: String,
    val deliveredAt: Instant,
)

interface Transport {
    val state: TransportState
    fun send(envelope: MessageEnvelope): DeliveryReceipt
}
