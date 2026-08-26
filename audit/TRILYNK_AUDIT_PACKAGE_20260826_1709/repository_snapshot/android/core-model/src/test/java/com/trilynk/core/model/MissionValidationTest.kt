package com.trilynk.core.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class MissionValidationTest {
    @Test
    fun incompleteMissionStaysDraft() {
        val (mission, validation) = MissionStateMachine.validateDraft(Mission())

        assertEquals(MissionStatus.DRAFT, mission.status)
        assertFalse(validation.isValid)
        assertTrue(validation.issues.any { it.step == MissionSetupStep.DATA })
    }

    @Test
    fun completeMissionCanBecomeActive() {
        val readyMission = MissionStateMachine.validateDraft(validMission()).first
        val activeMission = MissionStateMachine.activate(readyMission)

        assertEquals(MissionStatus.READY, readyMission.status)
        assertEquals(MissionStatus.ACTIVE, activeMission.status)
    }

    @Test
    fun loraCannotCarryAudioVideoOrDroneControl() {
        val invalid = validMission().copy(
            networkPolicy = NetworkPolicy(loraAllowsAudioVideoOrDroneControl = true),
        )
        val validation = MissionValidator.validate(invalid)

        assertFalse(validation.isValid)
        assertTrue(validation.issues.any { it.field == "loraPolicy" })
    }

    @Test
    fun activationRequiresReadyStatus() {
        assertThrows(IllegalArgumentException::class.java) {
            MissionStateMachine.activate(validMission())
        }
    }

    private fun validMission(): Mission {
        val member = MissionMember(displayName = "Operador Alfa", role = MissionRole.OPERATOR)
        val now = Instant.parse("2026-08-12T10:30:00Z")
        return Mission(
            name = "Operacion Condor 01",
            code = "CONDOR-01",
            operationType = "BUSQUEDA Y ASISTENCIA",
            coordinatorUserId = "admin-01",
            startAt = now,
            endAt = now.plusSeconds(4 * 60 * 60),
            members = listOf(member),
            teams = listOf(MissionTeam(name = "Equipo Alfa", memberIds = listOf(member.id))),
            geoArea = GeoArea(
                center = GeoPoint(<REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
                radiusMeters = 3200.0,
                source = LocationSource.MANUAL,
                capturedAt = now,
                accuracyMeters = 6.0,
            ),
            networkPolicy = NetworkPolicy(halowEnabled = true, loraEnabled = true, backhaulEnabled = true),
            security = MissionSecurity(certificatesConfigured = false),
        )
    }
}
