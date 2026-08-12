package com.trilynk.module.markers

import com.trilynk.core.cot.CotMarkerAdapter
import com.trilynk.core.database.MarkerRepository
import com.trilynk.core.database.OutboxRepository
import com.trilynk.core.model.GeoPoint
import com.trilynk.core.model.Marker
import com.trilynk.core.model.MarkerType
import com.trilynk.core.model.OperationResult
import com.trilynk.core.network.MessageEnvelope
import com.trilynk.core.network.MessagePriority
import com.trilynk.core.network.TransportPolicyEngine
import com.trilynk.core.network.TransportState
import java.time.Duration
import java.time.Instant

class MarkerWorkflow(
    private val markerRepository: MarkerRepository,
    private val outboxRepository: OutboxRepository,
    private val policyEngine: TransportPolicyEngine = TransportPolicyEngine(),
) {
    fun loadMarkers(): List<Marker> = markerRepository.loadMarkers()

    fun createMarker(
        name: String,
        type: MarkerType,
        description: String,
        point: GeoPoint,
        transports: List<TransportState>,
        now: Instant = Instant.now(),
    ): OperationResult {
        return saveMarker(
            marker = Marker(
                name = name.ifBlank { "Marcador TRILYNK" },
                type = type,
                description = description,
                point = point,
                createdAt = now,
                expiresAt = now.plus(Duration.ofHours(1)),
            ),
            transports = transports,
            now = now,
            action = "creado",
        )
    }

    fun updateMarker(
        existing: Marker,
        name: String,
        type: MarkerType,
        description: String,
        transports: List<TransportState>,
        now: Instant = Instant.now(),
    ): OperationResult {
        return saveMarker(
            marker = existing.copy(
                name = name.ifBlank { existing.name },
                type = type,
                description = description,
            ),
            transports = transports,
            now = now,
            action = "actualizado",
        )
    }

    fun deleteMarker(markerId: String) = markerRepository.delete(markerId)

    private fun saveMarker(
        marker: Marker,
        transports: List<TransportState>,
        now: Instant,
        action: String,
    ): OperationResult {
        val validMarker = marker.copy(
            expiresAt = if (marker.expiresAt.isAfter(now)) marker.expiresAt else now.plus(Duration.ofHours(1)),
        )
        markerRepository.upsert(validMarker)
        val cotXml = CotMarkerAdapter.toXml(validMarker)
        val envelope = MessageEnvelope(
            payload = cotXml,
            contentType = "application/cot+xml",
            priority = if (validMarker.type == MarkerType.EMERGENCY) {
                MessagePriority.P0_EMERGENCY
            } else {
                MessagePriority.P2_OPERATIONAL
            },
            createdAt = now,
            expiresAt = validMarker.expiresAt,
        )
        val outboxId = outboxRepository.enqueue(envelope)
        val selected = policyEngine.selectTransport(envelope, transports)
        if (selected == null) {
            outboxRepository.markAttempt(envelope.id, "none", "Sin transporte disponible")
        } else {
            outboxRepository.markAttempt(envelope.id, selected.id, "Entrega simulada aceptada")
        }
        return OperationResult(
            marker = validMarker,
            cotXml = cotXml,
            outboxId = outboxId,
            transportId = selected?.id,
            message = selected?.let { "Marcador $action encolado por ${it.id}" }
                ?: "Marcador $action encolado sin ruta disponible",
        )
    }
}
