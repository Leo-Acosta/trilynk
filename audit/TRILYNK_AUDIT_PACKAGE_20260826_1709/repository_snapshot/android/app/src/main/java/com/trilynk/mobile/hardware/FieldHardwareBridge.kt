package com.trilynk.mobile.hardware

import android.content.Context
import com.trilynk.feature.compass.AndroidCompassSensorDataSource
import com.trilynk.feature.compass.CompassReading
import com.trilynk.feature.compass.CompassSensorDataSource
import com.trilynk.module.audio.AndroidMediaHardwareProbe
import com.trilynk.module.audio.MediaHardwareCapabilities
import com.trilynk.module.location.AndroidFieldLocationDataSource
import com.trilynk.module.location.FieldLocationDataSource
import com.trilynk.module.location.FieldLocationSnapshot
import com.trilynk.module.location.FieldLocationStatus

data class FieldHardwareSnapshot(
    val active: Boolean = false,
    val location: FieldLocationSnapshot = FieldLocationSnapshot(),
    val compass: CompassReading? = null,
    val media: MediaHardwareCapabilities,
)

class FieldHardwareBridge(
    context: Context,
    private val locationSource: FieldLocationDataSource = AndroidFieldLocationDataSource(context),
    private val compassSource: CompassSensorDataSource = AndroidCompassSensorDataSource(context),
    private val mediaProbe: AndroidMediaHardwareProbe = AndroidMediaHardwareProbe(context),
) {
    private var callback: ((FieldHardwareSnapshot) -> Unit)? = null
    private var compassUiCallback: ((CompassReading) -> Unit)? = null
    private var current = FieldHardwareSnapshot(media = mediaProbe.snapshot())

    fun start(onSnapshot: (FieldHardwareSnapshot) -> Unit) {
        stop()
        callback = onSnapshot
        current = current.copy(active = true, media = mediaProbe.snapshot())
        publish()
        locationSource.start { location ->
            current = current.copy(location = location)
            publish()
        }
        compassSource.start { compass ->
            current = current.copy(compass = compass)
            compassUiCallback?.invoke(compass)
            publish()
        }
    }

    fun refreshPermissions() {
        current = current.copy(media = mediaProbe.snapshot())
        publish()
        if (current.active && current.location.status == FieldLocationStatus.PERMISSION_REQUIRED) {
            callback?.let(::start)
        }
    }

    fun stop() {
        locationSource.stop()
        compassSource.stop()
        current = current.copy(active = false)
        callback = null
    }

    fun compassDataSource(): CompassSensorDataSource = object : CompassSensorDataSource {
        override fun start(onReading: (CompassReading) -> Unit) {
            compassUiCallback = onReading
            current.compass?.let(onReading)
        }

        override fun stop() {
            compassUiCallback = null
        }
    }

    private fun publish() = callback?.invoke(current)
}
