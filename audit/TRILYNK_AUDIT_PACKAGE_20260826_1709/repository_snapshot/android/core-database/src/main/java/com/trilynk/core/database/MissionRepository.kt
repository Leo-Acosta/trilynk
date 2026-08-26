package com.trilynk.core.database

import android.content.Context
import com.trilynk.core.model.GeoArea
import com.trilynk.core.model.GeoPoint
import com.trilynk.core.model.LocationSource
import com.trilynk.core.model.Mission
import com.trilynk.core.model.MissionMember
import com.trilynk.core.model.MissionRole
import com.trilynk.core.model.MissionSecurity
import com.trilynk.core.model.MissionStatus
import com.trilynk.core.model.MissionTeam
import com.trilynk.core.model.NetworkPolicy
import java.io.File
import java.time.Instant

interface MissionRepository {
    fun loadDraft(): Mission?
    fun saveDraft(mission: Mission)
    fun loadActive(): Mission?
    fun saveActive(mission: Mission)
}

class InMemoryMissionRepository(initialDraft: Mission? = null) : MissionRepository {
    private var draft: Mission? = initialDraft
    private var active: Mission? = null

    override fun loadDraft(): Mission? = draft

    override fun saveDraft(mission: Mission) {
        draft = mission
    }

    override fun loadActive(): Mission? = active

    override fun saveActive(mission: Mission) {
        active = mission
    }
}

class FileMissionRepository(context: Context) : MissionRepository {
    private val draftFile = context.filesDir.resolve("mission-draft.tsv")
    private val activeFile = context.filesDir.resolve("mission-active.tsv")

    override fun loadDraft(): Mission? = load(draftFile)

    override fun saveDraft(mission: Mission) {
        writeAtomically(draftFile, encodeMission(mission))
    }

    override fun loadActive(): Mission? = load(activeFile)

    override fun saveActive(mission: Mission) {
        writeAtomically(activeFile, encodeMission(mission))
    }

    private fun load(file: File): Mission? {
        if (!file.exists()) return null
        return runCatching { decodeMission(file.readText()) }.getOrNull()
    }

    private fun writeAtomically(file: File, content: String) {
        val parent = checkNotNull(file.parentFile) { "Mission storage requires a parent directory" }
        val tempFile = parent.resolve("${file.name}.tmp")
        tempFile.writeText(content)
        if (file.exists()) file.delete()
        tempFile.renameTo(file)
    }
}

fun encodeMission(mission: Mission): String = listOf(
    "TRILYNK_MISSION_V1",
    mission.missionId,
    mission.name,
    mission.code,
    mission.operationType,
    mission.coordinatorUserId,
    mission.description,
    mission.startAt?.toString().orEmpty(),
    mission.endAt?.toString().orEmpty(),
    encodeMembers(mission.members),
    encodeTeams(mission.teams),
    encodeGeoArea(mission.geoArea),
    encodeNetworkPolicy(mission.networkPolicy),
    encodeSecurity(mission.security),
    mission.status.name,
    mission.createdAt.toString(),
    mission.updatedAt.toString(),
    mission.version.toString(),
).joinToString("\t") { it.escapeField() }

fun decodeMission(row: String): Mission {
    val parts = row.trim().split("\t").map { it.unescapeField() }
    require(parts.size == 18) { "invalid mission row" }
    require(parts[0] == "TRILYNK_MISSION_V1") { "unsupported mission row version" }
    return Mission(
        missionId = parts[1],
        name = parts[2],
        code = parts[3],
        operationType = parts[4],
        coordinatorUserId = parts[5],
        description = parts[6],
        startAt = parts[7].toInstantOrNull(),
        endAt = parts[8].toInstantOrNull(),
        members = decodeMembers(parts[9]),
        teams = decodeTeams(parts[10]),
        geoArea = decodeGeoArea(parts[11]),
        networkPolicy = decodeNetworkPolicy(parts[12]),
        security = decodeSecurity(parts[13]),
        status = MissionStatus.valueOf(parts[14]),
        createdAt = Instant.parse(parts[15]),
        updatedAt = Instant.parse(parts[16]),
        version = parts[17].toInt(),
    )
}

private fun encodeMembers(members: List<MissionMember>): String = members.joinToString("|") { member ->
    listOf(member.id, member.displayName, member.role.name).joinToString(",") { it.escapeListField() }
}

private fun decodeMembers(value: String): List<MissionMember> {
    if (value.isBlank()) return emptyList()
    return value.split("|").map { item ->
        val parts = item.split(",").map { it.unescapeListField() }
        MissionMember(id = parts[0], displayName = parts[1], role = MissionRole.valueOf(parts[2]))
    }
}

private fun encodeTeams(teams: List<MissionTeam>): String = teams.joinToString("|") { team ->
    listOf(team.id, team.name, team.memberIds.joinToString(";") { it.escapeListField() })
        .joinToString(",") { it.escapeListField() }
}

private fun decodeTeams(value: String): List<MissionTeam> {
    if (value.isBlank()) return emptyList()
    return value.split("|").map { item ->
        val parts = item.split(",").map { it.unescapeListField() }
        MissionTeam(
            id = parts[0],
            name = parts[1],
            memberIds = parts.getOrNull(2)?.split(";")?.filter { it.isNotBlank() }?.map { it.unescapeListField() } ?: emptyList(),
        )
    }
}

private fun encodeGeoArea(area: GeoArea?): String {
    if (area == null) return ""
    return listOf(
        area.center.latitude.toString(),
        area.center.longitude.toString(),
        area.center.altitudeMeters.toString(),
        area.center.circularErrorMeters.toString(),
        area.center.verticalErrorMeters.toString(),
        area.radiusMeters.toString(),
        area.source.name,
        area.capturedAt.toString(),
        area.accuracyMeters?.toString().orEmpty(),
        area.polygon.joinToString(";") { point -> "${point.latitude}:${point.longitude}" },
    ).joinToString(",") { it.escapeListField() }
}

private fun decodeGeoArea(value: String): GeoArea? {
    if (value.isBlank()) return null
    val parts = value.split(",").map { it.unescapeListField() }
    return GeoArea(
        center = GeoPoint(
            latitude = parts[0].toDouble(),
            longitude = parts[1].toDouble(),
            altitudeMeters = parts[2].toDouble(),
            circularErrorMeters = parts[3].toDouble(),
            verticalErrorMeters = parts[4].toDouble(),
        ),
        radiusMeters = parts[5].toDouble(),
        source = LocationSource.valueOf(parts[6]),
        capturedAt = Instant.parse(parts[7]),
        accuracyMeters = parts[8].toDoubleOrNull(),
        polygon = parts.getOrNull(9)
            ?.split(";")
            ?.filter { it.isNotBlank() }
            ?.map {
                val point = it.split(":")
                GeoPoint(point[0].toDouble(), point[1].toDouble())
            }
            ?: emptyList(),
    )
}

private fun encodeNetworkPolicy(policy: NetworkPolicy): String = listOf(
    policy.halowEnabled,
    policy.loraEnabled,
    policy.backhaulEnabled,
    policy.loraAllowsAudioVideoOrDroneControl,
).joinToString(",")

private fun decodeNetworkPolicy(value: String): NetworkPolicy {
    val parts = value.split(",")
    return NetworkPolicy(
        halowEnabled = parts[0].toBoolean(),
        loraEnabled = parts[1].toBoolean(),
        backhaulEnabled = parts[2].toBoolean(),
        loraAllowsAudioVideoOrDroneControl = parts[3].toBoolean(),
    )
}

private fun encodeSecurity(security: MissionSecurity): String = listOf(
    security.certificatesConfigured,
    security.localAuthRequired,
    security.criticalActionsRequireConfirmation,
).joinToString(",")

private fun decodeSecurity(value: String): MissionSecurity {
    val parts = value.split(",")
    return MissionSecurity(
        certificatesConfigured = parts[0].toBoolean(),
        localAuthRequired = parts[1].toBoolean(),
        criticalActionsRequireConfirmation = parts[2].toBoolean(),
    )
}

private fun String.toInstantOrNull(): Instant? = if (isBlank()) null else Instant.parse(this)

private fun String.escapeField(): String = replace("\\", "\\\\")
    .replace("\t", "\\t")
    .replace("\n", "\\n")

private fun String.unescapeField(): String {
    val builder = StringBuilder()
    var escape = false
    for (char in this) {
        if (escape) {
            builder.append(
                when (char) {
                    't' -> '\t'
                    'n' -> '\n'
                    else -> char
                },
            )
            escape = false
        } else if (char == '\\') {
            escape = true
        } else {
            builder.append(char)
        }
    }
    return builder.toString()
}

private fun String.escapeListField(): String = replace("\\", "\\\\")
    .replace("|", "\\p")
    .replace(",", "\\c")
    .replace(";", "\\s")

private fun String.unescapeListField(): String {
    val builder = StringBuilder()
    var escape = false
    for (char in this) {
        if (escape) {
            builder.append(
                when (char) {
                    'p' -> '|'
                    'c' -> ','
                    's' -> ';'
                    else -> char
                },
            )
            escape = false
        } else if (char == '\\') {
            escape = true
        } else {
            builder.append(char)
        }
    }
    return builder.toString()
}
