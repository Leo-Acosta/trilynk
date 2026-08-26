package com.trilynk.module.drone

import com.trilynk.core.model.GeoPoint
import org.junit.Assert.assertTrue
import org.junit.Test

class AirSafetyPolicyTest {
    private val geofence = AirGeofence(
        id = "test-box",
        southWest = GeoPoint(-34.75, -58.55),
        northEast = GeoPoint(-34.45, -58.25),
    )

    @Test
    fun rejectsForbiddenCommands() {
        val result = AirSafetyPolicy.validate(
            AirCommand(type = AirCommandType.WEAPON_RELEASE, mode = AirMode.SIMULATED),
            geofence,
        )

        assertTrue(result is AirPolicyResult.Rejected)
    }

    @Test
    fun rejectsOutsideGeofence() {
        val result = AirSafetyPolicy.validate(
            AirCommand(
                type = AirCommandType.SET_SIMULATED_POSITION,
                mode = AirMode.SIMULATED,
                point = GeoPoint(-35.0, -59.0),
            ),
            geofence,
        )

        assertTrue(result is AirPolicyResult.Rejected)
    }

    @Test
    fun acceptsSimulatedPositionInsideGeofence() {
        val result = AirSafetyPolicy.validate(
            AirCommand(
                type = AirCommandType.SET_SIMULATED_POSITION,
                mode = AirMode.SIMULATED,
                point = GeoPoint(-34.6, -58.4),
            ),
            geofence,
        )

        assertTrue(result is AirPolicyResult.Accepted)
    }
}
