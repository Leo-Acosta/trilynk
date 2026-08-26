package com.trilynk.core.network

class TransportPolicyEngine {
    fun selectTransport(envelope: MessageEnvelope, transports: List<TransportState>): TransportState? {
        val available = transports.filter { it.isAvailable && supports(it, envelope.priority) }
        return available.minWithOrNull(
            compareBy<TransportState> { routePenalty(it.type, envelope.priority) }
                .thenBy { it.estimatedLatencyMs }
                .thenBy { it.energyCost.ordinal },
        )
    }

    fun supports(transport: TransportState, priority: MessagePriority): Boolean {
        if (!transport.isAvailable) return false
        val caps = transport.capabilities
        return when (priority) {
            MessagePriority.P0_EMERGENCY -> caps.canSendMessages
            MessagePriority.P1_POSITION -> caps.canSendMessages
            MessagePriority.P2_OPERATIONAL -> caps.canSendMessages && transport.type != TransportType.LORA
            MessagePriority.P3_AUDIO -> caps.canSendAudio && transport.type != TransportType.LORA
            MessagePriority.P4_VIDEO -> caps.canSendVideo && transport.type != TransportType.LORA
            MessagePriority.P5_CONTROL -> {
                caps.canSendSensitiveCommands &&
                    transport.type != TransportType.LORA &&
                    transport.securityLevel == SecurityLevel.AUTHENTICATED_ENCRYPTED
            }
        }
    }

    private fun routePenalty(type: TransportType, priority: MessagePriority): Int = when (priority) {
        MessagePriority.P0_EMERGENCY -> if (type == TransportType.HALOW_IP) 0 else 1
        MessagePriority.P1_POSITION -> if (type == TransportType.HALOW_IP) 0 else 1
        else -> if (type == TransportType.HALOW_IP) 0 else 2
    }
}
