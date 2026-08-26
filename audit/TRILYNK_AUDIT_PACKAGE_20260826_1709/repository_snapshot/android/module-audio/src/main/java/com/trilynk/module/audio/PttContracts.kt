package com.trilynk.module.audio

import com.trilynk.core.network.TransportType
import java.time.Instant

enum class MediaKind {
    PTT_AUDIO,
    VIDEO_CALL,
    DRONE_VIDEO,
}

enum class MediaSessionStatus {
    REQUESTED,
    ACTIVE,
    ENDED,
    REJECTED,
}

data class MediaSessionRequest(
    val kind: MediaKind,
    val operatorId: String,
    val transportType: TransportType,
) {
    init {
        require(operatorId.length in 1..64) { "operatorId must be 1-64 chars" }
    }
}

data class MediaSession(
    val id: String,
    val kind: MediaKind,
    val operatorId: String,
    val transportType: TransportType,
    val status: MediaSessionStatus,
    val createdAt: Instant,
    val updatedAt: Instant,
    val rejectReason: String? = null,
)

object MediaTransportPolicy {
    fun validate(request: MediaSessionRequest): MediaPolicyResult {
        if (request.transportType == TransportType.LORA) {
            return MediaPolicyResult.Rejected("media_not_allowed_over_lora")
        }
        if (request.transportType != TransportType.HALOW_IP && request.transportType != TransportType.BACKHAUL) {
            return MediaPolicyResult.Rejected("media_requires_ip_transport")
        }
        if (request.kind != MediaKind.PTT_AUDIO) {
            return MediaPolicyResult.Rejected("media_kind_not_implemented_in_phase_7")
        }
        return MediaPolicyResult.Accepted
    }
}

sealed interface MediaPolicyResult {
    data object Accepted : MediaPolicyResult
    data class Rejected(val reason: String) : MediaPolicyResult
}
