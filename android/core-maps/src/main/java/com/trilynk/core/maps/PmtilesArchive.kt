package com.trilynk.core.maps

import java.io.ByteArrayInputStream
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.zip.GZIPInputStream

internal data class PmtilesHeader(
    val rootOffset: Long,
    val rootLength: Long,
    val leafOffset: Long,
    val tileDataOffset: Long,
    val internalCompression: Int,
    val tileCompression: Int,
    val tileType: PmtilesTileType,
    val minZoom: Int,
    val maxZoom: Int,
)

internal enum class PmtilesTileType(val code: Int, val contentType: String, val isRaster: Boolean) {
    UNKNOWN(0, "application/octet-stream", false),
    MVT(1, "application/vnd.mapbox-vector-tile", false),
    PNG(2, "image/png", true),
    JPEG(3, "image/jpeg", true),
    WEBP(4, "image/webp", true),
    AVIF(5, "image/avif", true),
    MLT(6, "application/vnd.mapbox-vector-tile", false),
    ;

    companion object {
        fun fromCode(code: Int): PmtilesTileType = entries.firstOrNull { it.code == code } ?: UNKNOWN
    }
}

internal data class PmtilesEntry(
    val tileId: Long,
    val offset: Long,
    val length: Int,
    val runLength: Long,
)

internal data class PmtilesTile(val bytes: ByteArray, val gzipEncoded: Boolean)

/** Minimal PMTiles v3 reader used by the local-only Android tile bridge. */
internal class PmtilesArchive(private val file: File) : AutoCloseable {
    private val source = RandomAccessFile(file, "r")
    val header: PmtilesHeader = readHeader()
    private val rootEntries = readDirectory(header.rootOffset, header.rootLength)

    fun tile(z: Int, x: Int, y: Int): PmtilesTile? {
        if (z !in header.minZoom..header.maxZoom || x < 0 || y < 0) return null
        val size = 1 shl z
        if (x >= size || y >= size) return null
        val tileId = zxyToTileId(z, x, y)
        val root = findEntry(rootEntries, tileId) ?: return null
        val entry = if (root.runLength == 0L) {
            val leafEntries = readDirectory(header.leafOffset + root.offset, root.length.toLong())
            findEntry(leafEntries, tileId)
        } else {
            root
        } ?: return null
        if (entry.runLength <= 0 || tileId >= entry.tileId + entry.runLength) return null
        val bytes = readAt(header.tileDataOffset + entry.offset, entry.length)
        return PmtilesTile(bytes, gzipEncoded = header.tileCompression == COMPRESSION_GZIP)
    }

    override fun close() = source.close()

    private fun readHeader(): PmtilesHeader {
        val bytes = readAt(0, HEADER_SIZE)
        require(bytes.copyOfRange(0, 7).decodeToString() == "PMTiles") { "Archivo PMTiles invalido" }
        require(bytes[7].toInt() == 3) { "Solo PMTiles v3 es compatible" }
        val buffer = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        fun u64(offset: Int): Long = buffer.getLong(offset).also { require(it >= 0) }
        return PmtilesHeader(
            rootOffset = u64(8),
            rootLength = u64(16),
            leafOffset = u64(40),
            tileDataOffset = u64(56),
            internalCompression = bytes[97].toInt() and 0xff,
            tileCompression = bytes[98].toInt() and 0xff,
            tileType = PmtilesTileType.fromCode(bytes[99].toInt() and 0xff),
            minZoom = bytes[100].toInt() and 0xff,
            maxZoom = bytes[101].toInt() and 0xff,
        )
    }

    private fun readDirectory(offset: Long, length: Long): List<PmtilesEntry> {
        require(length in 1..MAX_DIRECTORY_BYTES) { "Directorio PMTiles fuera de limite" }
        var bytes = readAt(offset, length.toInt())
        if (header.internalCompression == COMPRESSION_GZIP) {
            bytes = GZIPInputStream(ByteArrayInputStream(bytes)).use { it.readBytes() }
        }
        val cursor = VarintCursor(bytes)
        val count = cursor.read().toInt()
        require(count in 1..MAX_DIRECTORY_ENTRIES) { "Cantidad de entradas PMTiles invalida" }
        val ids = LongArray(count)
        val runs = LongArray(count)
        val lengths = IntArray(count)
        val offsets = LongArray(count)
        var lastId = 0L
        repeat(count) { index ->
            lastId += cursor.read()
            ids[index] = lastId
        }
        repeat(count) { runs[it] = cursor.read() }
        repeat(count) { lengths[it] = cursor.read().toInt() }
        repeat(count) { index ->
            val encoded = cursor.read()
            offsets[index] = if (encoded == 0L && index > 0) {
                offsets[index - 1] + lengths[index - 1]
            } else {
                encoded - 1L
            }
        }
        return List(count) { PmtilesEntry(ids[it], offsets[it], lengths[it], runs[it]) }
    }

    private fun readAt(offset: Long, length: Int): ByteArray {
        require(offset >= 0 && length >= 0 && offset + length <= source.length()) { "Lectura PMTiles fuera del archivo" }
        return ByteArray(length).also {
            synchronized(source) {
                source.seek(offset)
                source.readFully(it)
            }
        }
    }

    companion object {
        private const val HEADER_SIZE = 127
        private const val COMPRESSION_GZIP = 2
        private const val MAX_DIRECTORY_BYTES = 16L * 1024L * 1024L
        private const val MAX_DIRECTORY_ENTRIES = 1_000_000

        internal fun findEntry(entries: List<PmtilesEntry>, tileId: Long): PmtilesEntry? {
            var low = 0
            var high = entries.lastIndex
            var candidate: PmtilesEntry? = null
            while (low <= high) {
                val mid = (low + high).ushr(1)
                val entry = entries[mid]
                if (entry.tileId <= tileId) {
                    candidate = entry
                    low = mid + 1
                } else {
                    high = mid - 1
                }
            }
            return candidate
        }

        internal fun zxyToTileId(z: Int, xValue: Int, yValue: Int): Long {
            require(z in 0..30)
            var x = xValue
            var y = yValue
            var distance = 0L
            var scale = (1 shl z) / 2
            while (scale > 0) {
                val rx = if ((x and scale) != 0) 1 else 0
                val ry = if ((y and scale) != 0) 1 else 0
                distance += scale.toLong() * scale * ((3 * rx) xor ry)
                if (ry == 0) {
                    if (rx == 1) {
                        x = (1 shl z) - 1 - x
                        y = (1 shl z) - 1 - y
                    }
                    val swap = x
                    x = y
                    y = swap
                }
                scale /= 2
            }
            val zoomOffset = ((1L shl (2 * z)) - 1L) / 3L
            return zoomOffset + distance
        }
    }
}

private class VarintCursor(private val bytes: ByteArray) {
    private var index = 0
    fun read(): Long {
        var result = 0L
        var shift = 0
        while (index < bytes.size && shift <= 63) {
            val value = bytes[index++].toInt() and 0xff
            result = result or ((value and 0x7f).toLong() shl shift)
            if ((value and 0x80) == 0) return result
            shift += 7
        }
        error("Varint PMTiles truncado")
    }
}
