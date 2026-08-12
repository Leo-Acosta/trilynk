package com.trilynk.core.model

import java.time.Instant
import java.util.UUID

enum class MissionStatus {
    DRAFT,
    VALIDATING,
    READY,
    ACTIVE,
    PAUSED,
    COMPLETED,
    ARCHIVED,
}

enum class MissionSetupStep {
    DATA,
    TEAMS,
    MAP_AND_ZONE,
    NETWORKS,
    SECURITY,
    REVIEW,
}

enum class MissionRole {
    ADMIN,
    COORDINATOR,
    OPERATOR,
    OBSERVER,
}

enum class LocationSource {
    DEVICE_GPS,
    MANUAL,
    MAP_SELECTION,
    SIMULATED,
}

data class MissionMember(
    val id: String = UUID.randomUUID().toString(),
    val displayName: String,
    val role: MissionRole,
)

data class MissionTeam(
    val id: String = UUID.randomUUID().toString(),
    val name: String,
    val memberIds: List<String> = emptyList(),
)

data class GeoArea(
    val center: GeoPoint,
    val radiusMeters: Double,
    val polygon: List<GeoPoint> = emptyList(),
    val source: LocationSource,
    val capturedAt: Instant,
    val accuracyMeters: Double? = null,
) {
    init {
        require(radiusMeters > 0.0) { "radius must be positive" }
        require(polygon.isEmpty() || polygon.size >= 3) { "polygon requires at least three points" }
    }
}

data class NetworkPolicy(
    val halowEnabled: Boolean = true,
    val loraEnabled: Boolean = true,
    val backhaulEnabled: Boolean = false,
    val loraAllowsAudioVideoOrDroneControl: Boolean = false,
)

data class MissionSecurity(
    val certificatesConfigured: Boolean = false,
    val localAuthRequired: Boolean = true,
    val criticalActionsRequireConfirmation: Boolean = true,
)

data class Mission(
    val missionId: String = UUID.randomUUID().toString(),
    val name: String = "",
    val code: String = "",
    val operationType: String = "",
    val coordinatorUserId: String = "",
    val description: String = "",
    val startAt: Instant? = null,
    val endAt: Instant? = null,
    val members: List<MissionMember> = emptyList(),
    val teams: List<MissionTeam> = emptyList(),
    val geoArea: GeoArea? = null,
    val networkPolicy: NetworkPolicy = NetworkPolicy(),
    val security: MissionSecurity = MissionSecurity(),
    val status: MissionStatus = MissionStatus.DRAFT,
    val createdAt: Instant = Instant.now(),
    val updatedAt: Instant = createdAt,
    val version: Int = 1,
) {
    fun withStatus(next: MissionStatus): Mission = copy(
        status = next,
        updatedAt = Instant.now(),
        version = version + 1,
    )
}
