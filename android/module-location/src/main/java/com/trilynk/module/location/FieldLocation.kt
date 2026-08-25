package com.trilynk.module.location

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import androidx.core.content.ContextCompat

enum class FieldLocationStatus {
    IDLE,
    PERMISSION_REQUIRED,
    ACQUIRING,
    LIVE,
    DEGRADED,
    STALE,
    LOST,
    PROVIDER_DISABLED,
    UNAVAILABLE,
    ERROR,
}

data class FieldLocationReading(
    val latitude: Double,
    val longitude: Double,
    val accuracyMeters: Float,
    val altitudeMeters: Double?,
    val speedMetersPerSecond: Float?,
    val bearingDegrees: Float?,
    val capturedAtMillis: Long,
    val source: String,
)

data class FieldLocationSnapshot(
    val status: FieldLocationStatus = FieldLocationStatus.IDLE,
    val reading: FieldLocationReading? = null,
    val reason: String = "GPS detenido",
)

object FieldLocationPolicy {
    fun evaluate(
        reading: FieldLocationReading?,
        nowMillis: Long,
        staleAfterMillis: Long = 10_000,
        lostAfterMillis: Long = 30_000,
    ): FieldLocationSnapshot {
        if (reading == null) return FieldLocationSnapshot(FieldLocationStatus.ACQUIRING, reason = "Esperando primera lectura")
        if (!validCoordinates(reading.latitude, reading.longitude) || reading.capturedAtMillis > nowMillis + 2_000) {
            return FieldLocationSnapshot(FieldLocationStatus.ERROR, reason = "Lectura GPS invalida")
        }
        val age = (nowMillis - reading.capturedAtMillis).coerceAtLeast(0)
        val status = when {
            age >= lostAfterMillis -> FieldLocationStatus.LOST
            age >= staleAfterMillis -> FieldLocationStatus.STALE
            reading.accuracyMeters > 100f -> FieldLocationStatus.DEGRADED
            else -> FieldLocationStatus.LIVE
        }
        val reason = when (status) {
            FieldLocationStatus.LIVE -> "Lectura vigente"
            FieldLocationStatus.DEGRADED -> "Precision mayor a 100 m"
            FieldLocationStatus.STALE -> "Ubicacion obsoleta"
            FieldLocationStatus.LOST -> "Sin actualizacion GPS"
            else -> "Estado GPS"
        }
        return FieldLocationSnapshot(status, reading, reason)
    }

    fun validCoordinates(latitude: Double, longitude: Double): Boolean =
        latitude.isFinite() && longitude.isFinite() && latitude in -90.0..90.0 && longitude in -180.0..180.0
}

interface FieldLocationDataSource {
    fun start(onSnapshot: (FieldLocationSnapshot) -> Unit)
    fun stop()
}

class AndroidFieldLocationDataSource(context: Context) : FieldLocationDataSource, LocationListener {
    private val appContext = context.applicationContext
    private val manager = appContext.getSystemService(LocationManager::class.java)
    private var listener: ((FieldLocationSnapshot) -> Unit)? = null

    override fun start(onSnapshot: (FieldLocationSnapshot) -> Unit) {
        stop()
        listener = onSnapshot
        if (!hasLocationPermission()) {
            onSnapshot(FieldLocationSnapshot(FieldLocationStatus.PERMISSION_REQUIRED, reason = "Permiso de ubicacion requerido"))
            return
        }
        val provider = preferredProvider()
        if (provider == null) {
            onSnapshot(FieldLocationSnapshot(FieldLocationStatus.PROVIDER_DISABLED, reason = "GPS y red desactivados"))
            return
        }
        onSnapshot(FieldLocationSnapshot(FieldLocationStatus.ACQUIRING, reason = "Solicitando posicion fisica"))
        try {
            manager.requestLocationUpdates(provider, 1_000L, 1f, this)
            manager.getLastKnownLocation(provider)?.let(::onLocationChanged)
        } catch (_: SecurityException) {
            onSnapshot(FieldLocationSnapshot(FieldLocationStatus.PERMISSION_REQUIRED, reason = "Permiso revocado"))
        } catch (error: RuntimeException) {
            onSnapshot(FieldLocationSnapshot(FieldLocationStatus.ERROR, reason = error.message ?: "Error del proveedor GPS"))
        }
    }

    override fun stop() {
        runCatching { manager.removeUpdates(this) }
        listener = null
    }

    override fun onLocationChanged(location: Location) {
        val reading = FieldLocationReading(
            latitude = location.latitude,
            longitude = location.longitude,
            accuracyMeters = if (location.hasAccuracy()) location.accuracy else Float.MAX_VALUE,
            altitudeMeters = location.takeIf { it.hasAltitude() }?.altitude,
            speedMetersPerSecond = location.takeIf { it.hasSpeed() }?.speed,
            bearingDegrees = location.takeIf { it.hasBearing() }?.bearing,
            capturedAtMillis = location.time.takeIf { it > 0 } ?: System.currentTimeMillis(),
            source = location.provider?.uppercase() ?: "ANDROID_LOCATION",
        )
        listener?.invoke(FieldLocationPolicy.evaluate(reading, System.currentTimeMillis()))
    }

    override fun onProviderDisabled(provider: String) {
        listener?.invoke(FieldLocationSnapshot(FieldLocationStatus.PROVIDER_DISABLED, reason = "$provider desactivado"))
    }

    @Suppress("OVERRIDE_DEPRECATION")
    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit

    private fun hasLocationPermission(): Boolean =
        ContextCompat.checkSelfPermission(appContext, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(appContext, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    private fun preferredProvider(): String? = when {
        manager.isProviderEnabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
        manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
        else -> null
    }
}
