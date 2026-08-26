package com.trilynk.core.model

data class GeoPoint(
    val latitude: Double,
    val longitude: Double,
    val altitudeMeters: Double = 0.0,
    val circularErrorMeters: Double = 9999999.0,
    val verticalErrorMeters: Double = 9999999.0,
) {
    init {
        require(latitude in -90.0..90.0) { "latitude out of range" }
        require(longitude in -180.0..180.0) { "longitude out of range" }
    }
}
