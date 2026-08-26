package com.trilynk.module.audio

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat

enum class HardwarePermissionState { GRANTED, REQUIRED, UNAVAILABLE }

data class MediaHardwareCapabilities(
    val camera: HardwarePermissionState,
    val microphone: HardwarePermissionState,
)

class AndroidMediaHardwareProbe(context: Context) {
    private val appContext = context.applicationContext

    fun snapshot(): MediaHardwareCapabilities = MediaHardwareCapabilities(
        camera = stateFor(PackageManager.FEATURE_CAMERA_ANY, Manifest.permission.CAMERA),
        microphone = stateFor(PackageManager.FEATURE_MICROPHONE, Manifest.permission.RECORD_AUDIO),
    )

    private fun stateFor(feature: String, permission: String): HardwarePermissionState {
        if (!appContext.packageManager.hasSystemFeature(feature)) return HardwarePermissionState.UNAVAILABLE
        return if (ContextCompat.checkSelfPermission(appContext, permission) == PackageManager.PERMISSION_GRANTED) {
            HardwarePermissionState.GRANTED
        } else {
            HardwarePermissionState.REQUIRED
        }
    }
}
