package com.trilynk.core.network

import java.time.Instant

object SimulatedTransports {
    fun defaults(now: Instant = Instant.now()): List<TransportState> = listOf(
        TransportState(
            id = "halow-ip",
            type = TransportType.HALOW_IP,
            status = TransportStatus.AVAILABLE,
            estimatedBandwidthBps = 3_000_000,
            estimatedLatencyMs = 80,
            capabilities = TransportCapabilities(
                canSendMessages = true,
                canSendFiles = true,
                canSendAudio = true,
                canSendVideo = true,
                canSendSensitiveCommands = false,
            ),
            securityLevel = SecurityLevel.AUTHENTICATED,
            energyCost = EnergyCost.MEDIUM,
            lastCheckedAt = now,
        ),
        TransportState(
            id = "lora",
            type = TransportType.LORA,
            status = TransportStatus.AVAILABLE,
            estimatedBandwidthBps = 1_000,
            estimatedLatencyMs = 5_000,
            capabilities = TransportCapabilities(
                canSendMessages = true,
                canSendFiles = false,
                canSendAudio = false,
                canSendVideo = false,
                canSendSensitiveCommands = false,
            ),
            securityLevel = SecurityLevel.LINK_LOCAL,
            energyCost = EnergyCost.LOW,
            lastCheckedAt = now,
        ),
        TransportState(
            id = "backhaul",
            type = TransportType.BACKHAUL,
            status = TransportStatus.AVAILABLE,
            estimatedBandwidthBps = 10_000_000,
            estimatedLatencyMs = 180,
            capabilities = TransportCapabilities(
                canSendMessages = true,
                canSendFiles = true,
                canSendAudio = true,
                canSendVideo = true,
                canSendSensitiveCommands = true,
            ),
            securityLevel = SecurityLevel.AUTHENTICATED_ENCRYPTED,
            energyCost = EnergyCost.HIGH,
            lastCheckedAt = now,
        ),
    )
}
