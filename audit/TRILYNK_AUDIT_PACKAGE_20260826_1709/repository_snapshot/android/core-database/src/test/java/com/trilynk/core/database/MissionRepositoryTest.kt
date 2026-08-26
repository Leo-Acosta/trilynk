package com.trilynk.core.database

import com.trilynk.core.model.GeoArea
import com.trilynk.core.model.GeoPoint
import com.trilynk.core.model.LocationSource
import com.trilynk.core.model.Mission
import com.trilynk.core.model.MissionMember
import com.trilynk.core.model.MissionRole
import com.trilynk.core.model.MissionStatus
import com.trilynk.core.model.MissionTeam
import com.trilynk.core.model.NetworkPolicy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test
import java.time.Instant

class MissionRepositoryTest {
    @Test
    fun missionRoundTripPreservesCoreFields() {
        val mission = validMission()
        val restored = decodeMission(encodeMission(mission))

        assertEquals(mission.missionId, restored.missionId)
        assertEquals(mission.name, restored.name)
        assertEquals(mission.code, restored.code)
        assertEquals(mission.members.first().displayName, restored.members.first().displayName)
        assertEquals(mission.teams.first().name, restored.teams.first().name)
        assertEquals(mission.geoArea?.center?.latitude, restored.geoArea?.center?.latitude)
        assertEquals(mission.networkPolicy.backhaulEnabled, restored.networkPolicy.backhaulEnabled)
    }

    @Test
    fun inMemoryRepositoryStoresDraftAndActiveMission() {
        val repository = InMemoryMissionRepository()
        val draft = validMission()
        val active = draft.copy(status = MissionStatus.ACTIVE)

        repository.saveDraft(draft)
        repository.saveActive(active)

        assertNotNull(repository.loadDraft())
        assertNotNull(repository.loadActive())
        assertEquals(MissionStatus.DRAFT, repository.loadDraft()?.status)
        assertEquals(MissionStatus.ACTIVE, repository.loadActive()?.status)
    }

    private fun validMission(): Mission {
        val member = MissionMember(id = "member-1", displayName = "Operador Alfa", role = MissionRole.OPERATOR)
        val now = Instant.parse("2026-08-12T10:30:00Z")
        return Mission(
            missionId = "mission-1",
            name = "Operacion Condor 01",
            code = "CONDOR-01",
            operationType = "BUSQUEDA Y ASISTENCIA",
            coordinatorUserId = "admin-01",
            description = "Coordinacion y comunicaciones de campo",
            startAt = now,
            endAt = now.plusSeconds(4 * 60 * 60),
            members = listOf(member),
            teams = listOf(MissionTeam(id = "team-1", name = "Equipo Alfa", memberIds = listOf(member.id))),
            geoArea = GeoArea(
                center = GeoPoint(<REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
                radiusMeters = 3200.0,
                polygon = listOf(
                    GeoPoint(-34.60, -58.38),
                    GeoPoint(-34.61, -58.39),
                    GeoPoint(-34.62, -58.37),
                ),
                source = LocationSource.MANUAL,
                capturedAt = now,
                accuracyMeters = 6.0,
            ),
            networkPolicy = NetworkPolicy(halowEnabled = true, loraEnabled = true, backhaulEnabled = true),
        )
    }
}
