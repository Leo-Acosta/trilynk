package com.trilynk.core.database

import android.content.Context
import com.trilynk.core.model.GeoPoint
import com.trilynk.core.model.Marker
import com.trilynk.core.model.MarkerType
import java.time.Instant

interface MarkerRepository {
    fun loadMarkers(): List<Marker>
    fun upsert(marker: Marker)
    fun delete(markerId: String)
}

class FileMarkerRepository(context: Context) : MarkerRepository {
    private val file = context.filesDir.resolve("markers.tsv")

    override fun loadMarkers(): List<Marker> {
        if (!file.exists()) return emptyList()
        return file.readLines()
            .filter { it.isNotBlank() }
            .mapNotNull { line -> runCatching { decodeMarker(line) }.getOrNull() }
    }

    override fun upsert(marker: Marker) {
        val markers = loadMarkers().filterNot { it.id == marker.id } + marker
        writeAtomically(markers.joinToString(separator = "\n") { encodeMarker(it) })
    }

    override fun delete(markerId: String) {
        val markers = loadMarkers().filterNot { it.id == markerId }
        writeAtomically(markers.joinToString(separator = "\n") { encodeMarker(it) })
    }

    private fun writeAtomically(content: String) {
        val parent = checkNotNull(file.parentFile) { "Marker storage requires a parent directory" }
        val tempFile = parent.resolve("${file.name}.tmp")
        tempFile.writeText(content)
        if (file.exists()) file.delete()
        tempFile.renameTo(file)
    }

    private fun encodeMarker(marker: Marker): String = listOf(
        marker.id,
        marker.name,
        marker.type.name,
        marker.description,
        marker.point.latitude.toString(),
        marker.point.longitude.toString(),
        marker.point.altitudeMeters.toString(),
        marker.point.circularErrorMeters.toString(),
        marker.point.verticalErrorMeters.toString(),
        marker.createdAt.toString(),
        marker.expiresAt.toString(),
    ).joinToString("\t") { it.escapeField() }

    private fun decodeMarker(line: String): Marker {
        val parts = line.split("\t").map { it.unescapeField() }
        require(parts.size == 11) { "invalid marker row" }
        return Marker(
            id = parts[0],
            name = parts[1],
            type = MarkerType.valueOf(parts[2]),
            description = parts[3],
            point = GeoPoint(
                latitude = parts[4].toDouble(),
                longitude = parts[5].toDouble(),
                altitudeMeters = parts[6].toDouble(),
                circularErrorMeters = parts[7].toDouble(),
                verticalErrorMeters = parts[8].toDouble(),
            ),
            createdAt = Instant.parse(parts[9]),
            expiresAt = Instant.parse(parts[10]),
        )
    }

    private fun String.escapeField(): String = replace("\\", "\\\\")
        .replace("\t", "\\t")
        .replace("\n", "\\n")

    private fun String.unescapeField(): String {
        val builder = StringBuilder()
        var escape = false
        for (char in this) {
            if (escape) {
                builder.append(
                    when (char) {
                        't' -> '\t'
                        'n' -> '\n'
                        else -> char
                    },
                )
                escape = false
            } else if (char == '\\') {
                escape = true
            } else {
                builder.append(char)
            }
        }
        return builder.toString()
    }
}
