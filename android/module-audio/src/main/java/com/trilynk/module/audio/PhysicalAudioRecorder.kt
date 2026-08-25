package com.trilynk.module.audio

import android.content.Context
import android.media.MediaRecorder
import java.io.File
import java.security.MessageDigest
import java.time.Instant

enum class PhysicalCaptureStatus { IDLE, RECORDING, SAVED, CANCELLED, ERROR }

data class CapturedMedia(
    val file: File,
    val mimeType: String,
    val sizeBytes: Long,
    val sha256: String,
    val capturedAt: Instant,
    val physicalSource: Boolean,
)

data class PhysicalCaptureState(
    val status: PhysicalCaptureStatus = PhysicalCaptureStatus.IDLE,
    val media: CapturedMedia? = null,
    val detail: String = "Listo",
)

class PhysicalAudioRecorder(context: Context) : AutoCloseable {
    private val directory = File(context.filesDir, "physical-media/audio").apply { mkdirs() }
    private var recorder: MediaRecorder? = null
    private var output: File? = null

    var state: PhysicalCaptureState = PhysicalCaptureState()
        private set

    @Suppress("DEPRECATION")
    fun start(): PhysicalCaptureState {
        check(recorder == null) { "Ya existe una grabacion activa" }
        val file = File(directory, "voice-${System.currentTimeMillis()}.m4a")
        return runCatching {
            MediaRecorder().apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioEncodingBitRate(96_000)
                setAudioSamplingRate(44_100)
                setOutputFile(file.absolutePath)
                prepare()
                start()
            }.also { recorder = it }
            output = file
            PhysicalCaptureState(PhysicalCaptureStatus.RECORDING, detail = "Microfono fisico grabando")
        }.getOrElse {
            runCatching { file.delete() }
            PhysicalCaptureState(PhysicalCaptureStatus.ERROR, detail = it.message ?: "No se pudo iniciar el microfono")
        }.also { state = it }
    }

    fun stop(): PhysicalCaptureState {
        val active = recorder ?: return state
        val file = output
        return runCatching {
            active.stop()
            active.reset()
            active.release()
            recorder = null
            output = null
            require(file != null && file.length() > 0L) { "Grabacion vacia" }
            val media = capturedMedia(file, "audio/mp4")
            PhysicalCaptureState(PhysicalCaptureStatus.SAVED, media, "Nota de voz fisica guardada localmente")
        }.getOrElse {
            runCatching { active.release() }
            recorder = null
            output = null
            runCatching { file?.delete() }
            PhysicalCaptureState(PhysicalCaptureStatus.ERROR, detail = it.message ?: "No se pudo finalizar el audio")
        }.also { state = it }
    }

    fun cancel(): PhysicalCaptureState {
        runCatching { recorder?.stop() }
        runCatching { recorder?.release() }
        recorder = null
        output?.delete()
        output = null
        return PhysicalCaptureState(PhysicalCaptureStatus.CANCELLED, detail = "Grabacion descartada").also { state = it }
    }

    override fun close() {
        if (recorder != null) cancel()
    }
}

fun capturedMedia(file: File, mimeType: String): CapturedMedia {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
        while (true) {
            val count = input.read(buffer)
            if (count < 0) break
            digest.update(buffer, 0, count)
        }
    }
    return CapturedMedia(
        file = file,
        mimeType = mimeType,
        sizeBytes = file.length(),
        sha256 = digest.digest().joinToString("") { "%02x".format(it) },
        capturedAt = Instant.now(),
        physicalSource = true,
    )
}
