package com.trilynk.mobile.media

import android.content.Context
import android.net.Uri
import androidx.core.content.FileProvider
import com.trilynk.module.audio.CapturedMedia
import com.trilynk.module.audio.capturedMedia
import java.io.File

enum class PhysicalMediaKind(val mimeType: String, val extension: String) {
    PHOTO("image/jpeg", "jpg"),
    VIDEO("video/mp4", "mp4"),
}

data class PendingPhysicalCapture(val kind: PhysicalMediaKind, val file: File, val uri: Uri)

class PhysicalMediaCoordinator(private val context: Context) {
    private val directory = File(context.filesDir, "physical-media/camera").apply { mkdirs() }

    fun prepare(kind: PhysicalMediaKind): PendingPhysicalCapture {
        val file = File(directory, "${kind.name.lowercase()}-${System.currentTimeMillis()}.${kind.extension}")
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.media", file)
        return PendingPhysicalCapture(kind, file, uri)
    }

    fun complete(capture: PendingPhysicalCapture, success: Boolean): CapturedMedia? {
        if (!success || capture.file.length() <= 0L) {
            capture.file.delete()
            return null
        }
        return capturedMedia(capture.file, capture.kind.mimeType)
    }
}
