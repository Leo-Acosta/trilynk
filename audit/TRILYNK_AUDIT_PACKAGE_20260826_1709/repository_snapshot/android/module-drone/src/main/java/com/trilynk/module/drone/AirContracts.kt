package com.trilynk.module.drone

import com.trilynk.core.model.GeoPoint
import java.time.Instant

enum class AirMode {
    SIMULATED,
}

enum class AirCommandType {
    REQUEST_STATUS,
    SET_SIMULATED_POSITION,
    RETURN_TO_HOME_SIMULATED,
    ARM,
    TAKEOFF,
    PAYLOAD_RELEASE,
    WEAPON_RELEASE,
    TARGET_IDENTIFICATION,
    FACIAL_RECOGNITION,
    AUTONOMOUS_OFFENSIVE_ACTION,
}

data class AirGeofence(
    val id: String,
    val southWest: GeoPoint,
    val northEast: GeoPoint,
) {
    fun contains(point: GeoPoint): Boolean =
        point.latitude in southWest.latitude..northEast.latitude &&
            point.longitude in southWest.longitude..northEast.longitude
}

data class AirTelemetry(
    val vehicleId: String,
    val mode: AirMode,
    val connected: Boolean,
    val armed: Boolean,
    val point: GeoPoint,
    val batteryPercent: Int,
    val lastUpdatedAt: Instant,
)

data class AirCommand(
    val type: AirCommandType,
    val mode: AirMode,
    val point: GeoPoint? = null,
)

object AirSafetyPolicy {
    private val forbidden = setOf(
        AirCommandType.ARM,
        AirCommandType.TAKEOFF,
        AirCommandType.PAYLOAD_RELEASE,
        AirCommandType.WEAPON_RELEASE,
        AirCommandType.TARGET_IDENTIFICATION,
        AirCommandType.FACIAL_RECOGNITION,
        AirCommandType.AUTONOMOUS_OFFENSIVE_ACTION,
    )

    fun validate(command: AirCommand, geofence: AirGeofence): AirPolicyResult {
        if (command.mode != AirMode.SIMULATED) {
            return AirPolicyResult.Rejected("only_simulated_mode_allowed")
        }
        if (command.type in forbidden) {
            return AirPolicyResult.Rejected("forbidden_air_command")
        }
        if (command.type == AirCommandType.SET_SIMULATED_POSITION) {
            val point = command.point ?: return AirPolicyResult.Rejected("invalid_simulated_position")
            if (!geofence.contains(point)) {
                return AirPolicyResult.Rejected("outside_geofence")
            }
        }
        return AirPolicyResult.Accepted
    }
}

sealed interface AirPolicyResult {
    data object Accepted : AirPolicyResult
    data class Rejected(val reason: String) : AirPolicyResult
}
