package com.trilynk.core.model

import java.time.Instant
import java.util.UUID

data class Marker(
    val id: String = "trilynk-marker-${UUID.randomUUID()}",
    val name: String,
    val type: MarkerType,
    val description: String,
    val point: GeoPoint,
    val createdAt: Instant,
    val expiresAt: Instant,
)

enum class MarkerType(val cotType: String) {
    GENERIC("a-f-G-U-C"),
    OBSERVATION("a-u-G"),
    HAZARD("b-r-f-h-c"),
    EMERGENCY("b-a-o-tbl"),
}
