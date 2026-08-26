package com.trilynk.core.model

enum class OperationalLifecycleState {
    ACTIVE,
    BACKGROUND,
    DOZE,
    PROCESS_RESTART,
}

data class OperationalLifecycleInput(
    val state: OperationalLifecycleState,
    val authenticatedSession: Boolean,
    val continuousTrackingAuthorized: Boolean = false,
    val activeAudioSession: Boolean = false,
)

data class OperationalLifecycleDecision(
    val resumeLocation: Boolean,
    val resumeCompass: Boolean,
    val keepAudio: Boolean,
    val allowNetworkDrain: Boolean,
    val restoreDurableState: Boolean,
    val foregroundServiceRequired: Boolean,
    val visibleNotificationRequired: Boolean,
    val reason: String,
)

object OperationalLifecyclePolicy {
    fun evaluate(input: OperationalLifecycleInput): OperationalLifecycleDecision {
        if (!input.authenticatedSession) {
            return suspended("NO_AUTHENTICATED_SESSION", restore = input.state == OperationalLifecycleState.PROCESS_RESTART)
        }
        return when (input.state) {
            OperationalLifecycleState.ACTIVE -> OperationalLifecycleDecision(
                resumeLocation = true,
                resumeCompass = true,
                keepAudio = input.activeAudioSession,
                allowNetworkDrain = true,
                restoreDurableState = true,
                foregroundServiceRequired = false,
                visibleNotificationRequired = false,
                reason = "FOREGROUND_RESOURCES_ALLOWED",
            )
            OperationalLifecycleState.BACKGROUND -> {
                if (input.continuousTrackingAuthorized) {
                    OperationalLifecycleDecision(
                        resumeLocation = true,
                        resumeCompass = false,
                        keepAudio = false,
                        allowNetworkDrain = false,
                        restoreDurableState = true,
                        foregroundServiceRequired = true,
                        visibleNotificationRequired = true,
                        reason = "AUTHORIZED_TRACKING_REQUIRES_VISIBLE_SERVICE",
                    )
                } else suspended("BACKGROUND_SUSPENDS_SENSORS_AND_MEDIA", restore = true)
            }
            OperationalLifecycleState.DOZE -> suspended("DOZE_PRESERVES_DURABLE_QUEUE", restore = true)
            OperationalLifecycleState.PROCESS_RESTART -> suspended("RESTORE_DURABLE_STATE_BEFORE_RESUME", restore = true)
        }
    }

    private fun suspended(reason: String, restore: Boolean) = OperationalLifecycleDecision(
        resumeLocation = false,
        resumeCompass = false,
        keepAudio = false,
        allowNetworkDrain = false,
        restoreDurableState = restore,
        foregroundServiceRequired = false,
        visibleNotificationRequired = false,
        reason = reason,
    )
}

