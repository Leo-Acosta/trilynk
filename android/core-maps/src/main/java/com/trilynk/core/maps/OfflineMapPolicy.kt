package com.trilynk.core.maps

class OfflineMapPolicy(
    private val maxRegionAreaDegrees: Double = 4.0,
    private val maxZoom: Double = 16.0,
) {
    fun validate(region: OfflineMapRegion): OfflineMapPolicyResult {
        val latitudeSpan = region.northEast.latitude - region.southWest.latitude
        val longitudeSpan = region.northEast.longitude - region.southWest.longitude
        val area = latitudeSpan * longitudeSpan
        return when {
            area <= 0.0 -> OfflineMapPolicyResult.Rejected("La region offline no tiene area valida")
            area > maxRegionAreaDegrees -> OfflineMapPolicyResult.Rejected("La region offline excede el area maxima")
            region.maxZoom > maxZoom -> OfflineMapPolicyResult.Rejected("El zoom offline excede el limite inicial")
            else -> OfflineMapPolicyResult.Accepted
        }
    }
}

sealed interface OfflineMapPolicyResult {
    data object Accepted : OfflineMapPolicyResult
    data class Rejected(val reason: String) : OfflineMapPolicyResult
}
