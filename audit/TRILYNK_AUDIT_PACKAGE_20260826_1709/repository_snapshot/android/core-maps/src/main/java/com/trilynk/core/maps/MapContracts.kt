package com.trilynk.core.maps

import com.trilynk.core.model.GeoPoint

enum class MapEngine {
    LOCAL_GRID,
    MAPLIBRE,
}

data class MapViewport(
    val center: GeoPoint,
    val zoom: Double,
) {
    init {
        require(zoom in 0.0..22.0) { "zoom out of range" }
    }
}

data class OfflineMapRegion(
    val id: String,
    val name: String,
    val southWest: GeoPoint,
    val northEast: GeoPoint,
    val minZoom: Double,
    val maxZoom: Double,
) {
    init {
        require(southWest.latitude <= northEast.latitude) { "invalid latitude bounds" }
        require(southWest.longitude <= northEast.longitude) { "invalid longitude bounds" }
        require(minZoom <= maxZoom) { "invalid zoom range" }
    }
}

data class MapStyleSource(
    val id: String,
    val label: String,
    val uri: String,
    val requiresNetwork: Boolean,
) {
    val isLocal: Boolean get() = uri.startsWith("asset://") || uri.startsWith("file://")
}

object TrilynkMapDefaults {
    val initialViewport = MapViewport(
        center = GeoPoint(<REDACTED_COORDINATE>, <REDACTED_COORDINATE>, 31.0, 25.0, 25.0),
        zoom = 12.0,
    )

    val localStyle = MapStyleSource(
        id = "<REDACTED_TEST_CREDENTIAL>",
        label = "TRILYNK Local",
        uri = "asset://trilynk/styles/local-style.json",
        requiresNetwork = false,
    )
}
