package com.trilynk.core.model

import java.time.Instant

data class MissionValidationIssue(
    val step: MissionSetupStep,
    val field: String,
    val message: String,
)

data class MissionValidationResult(
    val issues: List<MissionValidationIssue>,
) {
    val isValid: Boolean = issues.isEmpty()
}

object MissionValidator {
    private val codePattern = Regex("^[A-Z0-9-]{3,24}$")

    fun validate(mission: Mission): MissionValidationResult {
        val issues = buildList {
            validateData(mission)
            validateTeams(mission)
            validateGeo(mission)
            validateNetworks(mission)
            validateSecurity(mission)
        }
        return MissionValidationResult(issues)
    }

    private fun MutableList<MissionValidationIssue>.validateData(mission: Mission) {
        if (mission.name.trim().length !in 3..80) {
            add(issue(MissionSetupStep.DATA, "name", "Mission name must have 3 to 80 characters"))
        }
        if (!codePattern.matches(mission.code)) {
            add(issue(MissionSetupStep.DATA, "code", "Mission code must match A-Z, 0-9 and dash, 3 to 24 chars"))
        }
        if (mission.operationType.isBlank()) {
            add(issue(MissionSetupStep.DATA, "operationType", "Operation type is required"))
        }
        if (mission.coordinatorUserId.isBlank()) {
            add(issue(MissionSetupStep.DATA, "coordinatorUserId", "Coordinator is required"))
        }
        if (mission.startAt == null || mission.endAt == null || !mission.endAt.isAfter(mission.startAt)) {
            add(issue(MissionSetupStep.DATA, "timeWindow", "End time must be after start time"))
        }
    }

    private fun MutableList<MissionValidationIssue>.validateTeams(mission: Mission) {
        if (mission.members.isEmpty()) {
            add(issue(MissionSetupStep.TEAMS, "members", "At least one member is required"))
        }
        if (mission.teams.isEmpty()) {
            add(issue(MissionSetupStep.TEAMS, "teams", "At least one team is required"))
        }
    }

    private fun MutableList<MissionValidationIssue>.validateGeo(mission: Mission) {
        val geoArea = mission.geoArea
        if (geoArea == null) {
            add(issue(MissionSetupStep.MAP_AND_ZONE, "geoArea", "Mission area is required"))
            return
        }
        if (geoArea.radiusMeters <= 0.0) {
            add(issue(MissionSetupStep.MAP_AND_ZONE, "radiusMeters", "Operational radius must be positive"))
        }
        if (geoArea.capturedAt.isAfter(Instant.now().plusSeconds(60))) {
            add(issue(MissionSetupStep.MAP_AND_ZONE, "capturedAt", "Location timestamp cannot be in the future"))
        }
    }

    private fun MutableList<MissionValidationIssue>.validateNetworks(mission: Mission) {
        if (!mission.networkPolicy.halowEnabled && !mission.networkPolicy.loraEnabled && !mission.networkPolicy.backhaulEnabled) {
            add(issue(MissionSetupStep.NETWORKS, "networkPolicy", "At least one transport must be enabled"))
        }
        if (mission.networkPolicy.loraAllowsAudioVideoOrDroneControl) {
            add(issue(MissionSetupStep.NETWORKS, "loraPolicy", "LoRa cannot transport audio, video or drone control"))
        }
    }

    private fun MutableList<MissionValidationIssue>.validateSecurity(mission: Mission) {
        if (!mission.security.localAuthRequired) {
            add(issue(MissionSetupStep.SECURITY, "localAuthRequired", "Local operator authentication is required"))
        }
        if (!mission.security.criticalActionsRequireConfirmation) {
            add(issue(MissionSetupStep.SECURITY, "criticalActionsRequireConfirmation", "Critical actions require confirmation"))
        }
    }

    private fun issue(step: MissionSetupStep, field: String, message: String): MissionValidationIssue =
        MissionValidationIssue(step = step, field = field, message = message)
}

object MissionStateMachine {
    fun validateDraft(mission: Mission): Pair<Mission, MissionValidationResult> {
        val validating = mission.withStatus(MissionStatus.VALIDATING)
        val result = MissionValidator.validate(validating)
        return if (result.isValid) {
            validating.withStatus(MissionStatus.READY) to result
        } else {
            validating.withStatus(MissionStatus.DRAFT) to result
        }
    }

    fun activate(mission: Mission): Mission {
        require(mission.status == MissionStatus.READY) { "mission must be READY before activation" }
        val validation = MissionValidator.validate(mission)
        require(validation.isValid) { "mission must be valid before activation" }
        return mission.withStatus(MissionStatus.ACTIVE)
    }
}
