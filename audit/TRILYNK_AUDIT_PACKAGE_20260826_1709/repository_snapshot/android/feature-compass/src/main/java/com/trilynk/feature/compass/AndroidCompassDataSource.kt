package com.trilynk.feature.compass

import android.content.Context
import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.view.Surface
import android.view.WindowManager
import com.trilynk.core.model.GeoPoint

class AndroidDeclinationProvider : DeclinationProvider {
    override fun declinationDegrees(location: GeoPoint?, altitudeMeters: Double?, atMillis: Long): Float? {
        if (location == null) return null
        return GeomagneticField(
            location.latitude.toFloat(),
            location.longitude.toFloat(),
            (altitudeMeters ?: location.altitudeMeters).toFloat(),
            atMillis,
        ).declination
    }
}

class DemoCompassSensorDataSource : CompassSensorDataSource {
    private var running = false

    override fun start(onReading: (CompassReading) -> Unit) {
        running = true
        onReading(
            CompassReading(
                headingDegrees = 27f,
                pitchDegrees = 2f,
                rollDegrees = -1f,
                accuracyDegrees = null,
                northReference = NorthReference.MAGNETIC,
                declinationDegrees = null,
                state = CompassState.DEMO,
                sourceLabel = "DEMO",
                capturedAtMillis = System.currentTimeMillis(),
            ),
        )
    }

    override fun stop() {
        running = false
    }
}

class AndroidCompassSensorDataSource(
    context: Context,
    private val declinationProvider: DeclinationProvider = AndroidDeclinationProvider(),
    private val locationProvider: () -> GeoPoint? = { null },
) : CompassSensorDataSource, SensorEventListener {
    private val appContext = context.applicationContext
    private val sensorManager = context.getSystemService(SensorManager::class.java)
    private val windowManager = context.getSystemService(WindowManager::class.java)
    private val rotationVectorSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
    private val accelerometer = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    private val magnetometer = sensorManager.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD)
    private val accelerometerValues = FloatArray(3)
    private val magnetometerValues = FloatArray(3)
    private val rotationMatrix = FloatArray(9)
    private val remappedMatrix = FloatArray(9)
    private val orientation = FloatArray(3)
    private val filter = CircularHeadingFilter()
    private var hasAccelerometer = false
    private var hasMagnetometer = false
    private var onReading: ((CompassReading) -> Unit)? = null
    private var usingRotationVector = false

    override fun start(onReading: (CompassReading) -> Unit) {
        this.onReading = onReading
        usingRotationVector = rotationVectorSensor != null
        if (rotationVectorSensor != null) {
            sensorManager.registerListener(this, rotationVectorSensor, SensorManager.SENSOR_DELAY_UI)
            return
        }
        if (accelerometer != null && magnetometer != null) {
            sensorManager.registerListener(this, accelerometer, SensorManager.SENSOR_DELAY_UI)
            sensorManager.registerListener(this, magnetometer, SensorManager.SENSOR_DELAY_UI)
            return
        }
        onReading(noSensorReading())
    }

    override fun stop() {
        sensorManager.unregisterListener(this)
        onReading = null
    }

    override fun onSensorChanged(event: SensorEvent) {
        when (event.sensor.type) {
            Sensor.TYPE_ROTATION_VECTOR -> {
                SensorManager.getRotationMatrixFromVector(rotationMatrix, event.values)
                emitReading(event.accuracy, "ROTATION_VECTOR")
            }
            Sensor.TYPE_ACCELEROMETER -> {
                System.arraycopy(event.values, 0, accelerometerValues, 0, accelerometerValues.size)
                hasAccelerometer = true
                emitFallbackIfReady(event.accuracy)
            }
            Sensor.TYPE_MAGNETIC_FIELD -> {
                System.arraycopy(event.values, 0, magnetometerValues, 0, magnetometerValues.size)
                hasMagnetometer = true
                emitFallbackIfReady(event.accuracy)
            }
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private fun emitFallbackIfReady(accuracy: Int) {
        if (!hasAccelerometer || !hasMagnetometer) return
        val ok = SensorManager.getRotationMatrix(rotationMatrix, null, accelerometerValues, magnetometerValues)
        if (!ok) {
            onReading?.invoke(noSensorReading())
            return
        }
        emitReading(accuracy, "ACCEL_MAG")
    }

    private fun emitReading(sensorAccuracy: Int, sourceLabel: String) {
        remapForDisplayRotation()
        SensorManager.getOrientation(remappedMatrix, orientation)
        val location = locationProvider()
        val declination = declinationProvider.declinationDegrees(location, location?.altitudeMeters, System.currentTimeMillis())
        val magneticHeading = Math.toDegrees(orientation[0].toDouble()).toFloat()
        val heading = filter.add(CompassMath.applyDeclination(magneticHeading, declination))
        val state = when {
            sourceLabel == "ACCEL_MAG" && sensorAccuracy <= SensorManager.SENSOR_STATUS_ACCURACY_LOW -> CompassState.ACTIVE_LOW_ACCURACY
            sourceLabel == "ACCEL_MAG" && sensorAccuracy == SensorManager.SENSOR_STATUS_UNRELIABLE -> CompassState.CALIBRATION_REQUIRED
            else -> CompassState.ACTIVE_OPTIMAL
        }
        onReading?.invoke(
            CompassReading(
                headingDegrees = heading,
                pitchDegrees = Math.toDegrees(orientation[1].toDouble()).toFloat(),
                rollDegrees = Math.toDegrees(orientation[2].toDouble()).toFloat(),
                accuracyDegrees = null,
                northReference = if (declination == null) NorthReference.MAGNETIC else NorthReference.TRUE,
                declinationDegrees = declination,
                state = state,
                sourceLabel = sourceLabel,
                capturedAtMillis = System.currentTimeMillis(),
            ),
        )
    }

    private fun remapForDisplayRotation() {
        val rotation = currentDisplayRotation()
        val axes = when (rotation) {
            Surface.ROTATION_90 -> SensorManager.AXIS_Y to SensorManager.AXIS_MINUS_X
            Surface.ROTATION_180 -> SensorManager.AXIS_MINUS_X to SensorManager.AXIS_MINUS_Y
            Surface.ROTATION_270 -> SensorManager.AXIS_MINUS_Y to SensorManager.AXIS_X
            else -> SensorManager.AXIS_X to SensorManager.AXIS_Y
        }
        SensorManager.remapCoordinateSystem(rotationMatrix, axes.first, axes.second, remappedMatrix)
    }

    @Suppress("DEPRECATION")
    private fun currentDisplayRotation(): Int = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        appContext.display?.rotation ?: Surface.ROTATION_0
    } else {
        windowManager.defaultDisplay.rotation
    }

    private fun noSensorReading(): CompassReading = CompassReading(
        headingDegrees = 0f,
        pitchDegrees = 0f,
        rollDegrees = 0f,
        accuracyDegrees = null,
        northReference = NorthReference.MAGNETIC,
        declinationDegrees = null,
        state = CompassState.NO_SENSOR,
        sourceLabel = "NO_SENSOR",
        capturedAtMillis = System.currentTimeMillis(),
    )
}
