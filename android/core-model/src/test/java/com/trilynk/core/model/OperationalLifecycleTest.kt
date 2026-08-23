package com.trilynk.core.model

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OperationalLifecycleTest {
    @Test
    fun foregroundResumesResourcesOnlyForAuthenticatedSession() {
        val active = OperationalLifecyclePolicy.evaluate(
            OperationalLifecycleInput(OperationalLifecycleState.ACTIVE, authenticatedSession = true),
        )
        assertTrue(active.resumeLocation)
        assertTrue(active.resumeCompass)
        assertTrue(active.allowNetworkDrain)

        val anonymous = OperationalLifecyclePolicy.evaluate(
            OperationalLifecycleInput(OperationalLifecycleState.ACTIVE, authenticatedSession = false),
        )
        assertFalse(anonymous.resumeLocation)
        assertFalse(anonymous.allowNetworkDrain)
    }

    @Test
    fun backgroundSuspendsSensorsAudioAndNetworkByDefault() {
        val decision = OperationalLifecyclePolicy.evaluate(
            OperationalLifecycleInput(
                state = OperationalLifecycleState.BACKGROUND,
                authenticatedSession = true,
                activeAudioSession = true,
            ),
        )
        assertFalse(decision.resumeLocation)
        assertFalse(decision.resumeCompass)
        assertFalse(decision.keepAudio)
        assertFalse(decision.foregroundServiceRequired)
        assertTrue(decision.restoreDurableState)
    }

    @Test
    fun authorizedBackgroundTrackingRequiresVisibleForegroundService() {
        val decision = OperationalLifecyclePolicy.evaluate(
            OperationalLifecycleInput(
                state = OperationalLifecycleState.BACKGROUND,
                authenticatedSession = true,
                continuousTrackingAuthorized = true,
            ),
        )
        assertTrue(decision.resumeLocation)
        assertTrue(decision.foregroundServiceRequired)
        assertTrue(decision.visibleNotificationRequired)
        assertFalse(decision.resumeCompass)
        assertFalse(decision.keepAudio)
    }

    @Test
    fun dozeAndRestartPreserveOnlyDurableState() {
        for (state in listOf(OperationalLifecycleState.DOZE, OperationalLifecycleState.PROCESS_RESTART)) {
            val decision = OperationalLifecyclePolicy.evaluate(
                OperationalLifecycleInput(state, authenticatedSession = true),
            )
            assertTrue(decision.restoreDurableState)
            assertFalse(decision.resumeLocation)
            assertFalse(decision.allowNetworkDrain)
        }
    }
}
