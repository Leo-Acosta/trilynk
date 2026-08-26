package com.trilynk.feature.compass

import com.trilynk.core.model.GeoPoint
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

enum class CompassState {
    LOADING,
    ACTIVE_OPTIMAL,
    ACTIVE_LOW_ACCURACY,
    CALIBRATION_REQUIRED,
    MAGNETIC_INTERFERENCE,
    GPS_COURSE_FALLBACK,
    NO_SENSOR,
    STALE_DATA,
    ENTITLEMENT_REQUIRED,
    DEMO,
}

enum class NorthReference {
    MAGNETIC,
    TRUE,
}

enum class MapOrientationMode {
    NORTH_UP,
    HEADING_UP,
    FREE,
}

enum class FeatureEntitlement {
    PREMIUM_COMPASS,
}

data class CompassReading(
    val headingDegrees: Float,
    val pitchDegrees: Float,
    val rollDegrees: Float,
    val accuracyDegrees: Float?,
    val northReference: NorthReference,
    val declinationDegrees: Float?,
    val state: CompassState,
    val sourceLabel: String,
    val capturedAtMillis: Long,
)

data class TargetBearing(
    val bearingDegrees: Float,
    val distanceMeters: Double,
)

interface CompassSensorDataSource {
    fun start(onReading: (CompassReading) -> Unit)
    fun stop()
}

interface DeclinationProvider {
    fun declinationDegrees(location: GeoPoint?, altitudeMeters: Double?, atMillis: Long): Float?
}

interface EntitlementProvider {
    fun has(feature: FeatureEntitlement): Boolean
    fun label(feature: FeatureEntitlement): String
}

class FakeEntitlementProvider(
    private val enabled: Boolean = true,
) : EntitlementProvider {
    override fun has(feature: FeatureEntitlement): Boolean = enabled

    override fun label(feature: FeatureEntitlement): String =
        if (enabled) "PREMIUM_COMPASS DEMO" else "ENTITLEMENT_REQUIRED DEMO"
}

object CompassMath {
    fun normalizeDegrees(degrees: Float): Float {
        val normalized = degrees % 360f
        return if (normalized < 0f) normalized + 360f else normalized
    }

    fun applyDeclination(magneticHeading: Float, declination: Float?): Float =
        normalizeDegrees(magneticHeading + (declination ?: 0f))

    fun cardinal(degrees: Float): String {
        val labels = listOf("N", "NE", "E", "SE", "S", "SO", "O", "NO")
        val index = ((normalizeDegrees(degrees) + 22.5f) / 45f).toInt() % labels.size
        return labels[index]
    }

    fun bearing(from: GeoPoint, to: GeoPoint): Float {
        val lat1 = from.latitude.toRadians()
        val lat2 = to.latitude.toRadians()
        val deltaLon = (to.longitude - from.longitude).toRadians()
        val y = sin(deltaLon) * cos(lat2)
        val x = cos(lat1) * sin(lat2) - sin(lat1) * cos(lat2) * cos(deltaLon)
        return normalizeDegrees(atan2(y, x).toDegrees().toFloat())
    }

    fun distanceMeters(from: GeoPoint, to: GeoPoint): Double {
        val earthRadius = 6_371_000.0
        val deltaLat = (to.latitude - from.latitude).toRadians()
        val deltaLon = (to.longitude - from.longitude).toRadians()
        val lat1 = from.latitude.toRadians()
        val lat2 = to.latitude.toRadians()
        val a = sin(deltaLat / 2) * sin(deltaLat / 2) +
            cos(lat1) * cos(lat2) * sin(deltaLon / 2) * sin(deltaLon / 2)
        val c = 2 * atan2(sqrt(a), sqrt(1 - a))
        return earthRadius * c
    }
}

class CircularHeadingFilter(private val maxSamples: Int = 8) {
    private val samples = ArrayDeque<Float>()

    fun add(degrees: Float): Float {
        samples.addLast(CompassMath.normalizeDegrees(degrees))
        while (samples.size > maxSamples) {
            samples.removeFirst()
        }
        val sinAverage = samples.sumOf { sin(it.toDouble().toRadians()) } / samples.size
        val cosAverage = samples.sumOf { cos(it.toDouble().toRadians()) } / samples.size
        return CompassMath.normalizeDegrees(atan2(sinAverage, cosAverage).toDegrees().toFloat())
    }
}

fun targetBearing(from: GeoPoint, to: GeoPoint): TargetBearing = TargetBearing(
    bearingDegrees = CompassMath.bearing(from, to),
    distanceMeters = CompassMath.distanceMeters(from, to),
)

fun compassStateFor(
    entitlement: EntitlementProvider,
    reading: CompassReading?,
    nowMillis: Long,
    staleAfterMillis: Long = 2_500,
): CompassState {
    if (!entitlement.has(FeatureEntitlement.PREMIUM_COMPASS)) return CompassState.ENTITLEMENT_REQUIRED
    if (reading == null) return CompassState.LOADING
    if (nowMillis - reading.capturedAtMillis > staleAfterMillis) return CompassState.STALE_DATA
    return reading.state
}

private fun Double.toRadians(): Double = this * PI / 180.0

private fun Double.toDegrees(): Double = this * 180.0 / PI
