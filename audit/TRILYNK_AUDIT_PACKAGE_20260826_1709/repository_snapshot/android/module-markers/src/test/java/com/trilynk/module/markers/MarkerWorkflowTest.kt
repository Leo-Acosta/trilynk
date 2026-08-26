package com.trilynk.module.markers

import com.trilynk.core.database.MarkerRepository
import com.trilynk.core.database.OutboxRepository
import com.trilynk.core.model.GeoPoint
import com.trilynk.core.model.Marker
import com.trilynk.core.model.MarkerType
import com.trilynk.core.network.MessageEnvelope
import com.trilynk.core.network.SimulatedTransports
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class MarkerWorkflowTest {
    private val now = Instant.parse("2026-08-11T12:00:00Z")

    @Test
    fun createMarkerPersistsCotAndOutboxEnvelope() {
        val markerRepository = InMemoryMarkerRepository()
        val outboxRepository = InMemoryOutboxRepository()
        val workflow = MarkerWorkflow(markerRepository, outboxRepository)

        val result = workflow.createMarker(
            name = "Observacion Alfa",
            type = MarkerType.OBSERVATION,
            description = "Punto controlado",
            point = GeoPoint(<REDACTED_COORDINATE>, <REDACTED_COORDINATE>),
            transports = SimulatedTransports.defaults(now),
            now = now,
        )

        assertEquals(1, markerRepository.loadMarkers().size)
        assertEquals(1, outboxRepository.loadPending().size)
        assertTrue(result.cotXml.contains("Observacion Alfa"))
        assertEquals("halow-ip", result.transportId)
    }

    @Test
    fun updateMarkerPreservesIdentityAndQueuesNewCot() {
        val markerRepository = InMemoryMarkerRepository()
        val outboxRepository = InMemoryOutboxRepository()
        val workflow = MarkerWorkflow(markerRepository, outboxRepository)
        val created = workflow.createMarker(
            name = "Original",
            type = MarkerType.GENERIC,
            description = "",
            point = GeoPoint(-34.0, -58.0),
            transports = SimulatedTransports.defaults(now),
            now = now,
        ).marker

        val updated = workflow.updateMarker(
            existing = created,
            name = "Actualizado",
            type = MarkerType.HAZARD,
            description = "Riesgo marcado",
            transports = SimulatedTransports.defaults(now),
            now = now.plusSeconds(10),
        ).marker

        assertEquals(created.id, updated.id)
        assertEquals("Actualizado", markerRepository.loadMarkers().single().name)
        assertEquals(MarkerType.HAZARD, markerRepository.loadMarkers().single().type)
        assertEquals(2, outboxRepository.loadPending().size)
    }
}

private class InMemoryMarkerRepository : MarkerRepository {
    private val markers = linkedMapOf<String, Marker>()

    override fun loadMarkers(): List<Marker> = markers.values.toList()

    override fun upsert(marker: Marker) {
        markers[marker.id] = marker
    }

    override fun delete(markerId: String) {
        markers.remove(markerId)
    }
}

private class InMemoryOutboxRepository : OutboxRepository {
    private val envelopes = mutableListOf<MessageEnvelope>()

    override fun enqueue(envelope: MessageEnvelope): String {
        envelopes += envelope
        return envelope.id
    }

    override fun loadPending(): List<MessageEnvelope> = envelopes.toList()

    override fun loadPending(now: Instant): List<MessageEnvelope> = envelopes.filterNot { it.isExpired(now) }

    override fun markAttempt(envelopeId: String, transportId: String, detail: String) = Unit
}
