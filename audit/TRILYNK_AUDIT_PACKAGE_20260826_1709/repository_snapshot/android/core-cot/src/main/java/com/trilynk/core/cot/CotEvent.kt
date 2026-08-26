package com.trilynk.core.cot

import com.trilynk.core.model.GeoPoint
import java.time.Instant

data class CotEvent(
    val uid: String,
    val type: String,
    val time: Instant,
    val start: Instant,
    val stale: Instant,
    val point: GeoPoint,
    val callsign: String,
    val remarks: String,
)
