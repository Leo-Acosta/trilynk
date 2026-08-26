package com.trilynk.core.maps

import android.content.Context
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

enum class OfflineMapRuntimeStatus { LOADING, ACTIVE, FALLBACK, ERROR }

enum class OfflineMapDataKind { VECTOR, IMAGERY }

data class OfflineMapRuntimeState(
    val status: OfflineMapRuntimeStatus,
    val detail: String,
    val styleUri: String? = null,
    val dataKind: OfflineMapDataKind? = null,
)

/** Serves a bundled PMTiles archive exclusively through Android loopback. */
class OfflinePmtilesServer private constructor(
    private val archive: PmtilesArchive,
    private val socket: ServerSocket,
    val sourceName: String,
) : AutoCloseable {
    private val running = AtomicBoolean(true)
    private val workers = Executors.newFixedThreadPool(2)
    private val acceptor = Thread({ acceptLoop() }, "trilynk-pmtiles-loopback").apply {
        isDaemon = true
        start()
    }

    val styleUri: String = "http://<REDACTED_PRIVATE_IP>.1:${socket.localPort}/style.json"
    val dataKind: OfflineMapDataKind = if (archive.header.tileType.isRaster) {
        OfflineMapDataKind.IMAGERY
    } else {
        OfflineMapDataKind.VECTOR
    }

    private fun acceptLoop() {
        while (running.get()) {
            runCatching { socket.accept() }
                .onSuccess { client -> workers.execute { client.use(::handle) } }
                .onFailure { if (running.get()) Thread.sleep(20) }
        }
    }

    private fun handle(client: Socket) {
        client.soTimeout = 4_000
        val reader = BufferedReader(InputStreamReader(client.getInputStream(), Charsets.US_ASCII))
        val request = reader.readLine()?.split(' ') ?: return
        if (request.size < 2 || request[0] != "GET") return respond(client, 405, "text/plain", "method".toByteArray())
        while (!reader.readLine().isNullOrEmpty()) Unit
        val path = request[1].substringBefore('?')
        when {
            path == "/style.json" -> respond(client, 200, "application/json", styleJson().toByteArray())
            TILE_PATH.matches(path) -> {
                val match = TILE_PATH.matchEntire(path) ?: return
                val z = match.groupValues[1].toInt()
                val x = match.groupValues[2].toInt()
                val y = match.groupValues[3].toInt()
                val tile = archive.tile(z, x, y)
                if (tile == null) respond(client, 204, archive.header.tileType.contentType, ByteArray(0))
                else respond(client, 200, archive.header.tileType.contentType, tile.bytes, tile.gzipEncoded)
            }
            else -> respond(client, 404, "text/plain", "not found".toByteArray())
        }
    }

    private fun respond(client: Socket, code: Int, contentType: String, body: ByteArray, gzip: Boolean = false) {
        val reason = when (code) { 200 -> "OK"; 204 -> "No Content"; 404 -> "Not Found"; else -> "Error" }
        val output = client.getOutputStream()
        val headers = buildString {
            append("HTTP/1.1 $code $reason\r\n")
            append("Content-Type: $contentType\r\n")
            append("Content-Length: ${body.size}\r\n")
            append("Cache-Control: public, max-age=31536000, immutable\r\n")
            if (gzip) append("Content-Encoding: gzip\r\n")
            append("Connection: close\r\n\r\n")
        }.toByteArray(Charsets.US_ASCII)
        output.write(headers)
        output.write(body)
        output.flush()
    }

    override fun close() {
        if (!running.compareAndSet(true, false)) return
        runCatching { socket.close() }
        workers.shutdownNow()
        runCatching { acceptor.join(500) }
        archive.close()
    }

    companion object {
        private const val ASSET_DIRECTORY = "trilynk/maps"
        private const val VECTOR_ASSET = "buenos-aires-argentina-10km.pmtiles"
        private const val IMAGERY_ASSET = "buenos-aires-argentina-imagery.pmtiles"
        private val TILE_PATH = Regex("/tiles/(\\d+)/(\\d+)/(\\d+)\\.tile")

        fun open(context: Context): OfflinePmtilesServer {
            val packagedAssets = context.assets.list(ASSET_DIRECTORY).orEmpty().toSet()
            val assetName = when {
                IMAGERY_ASSET in packagedAssets -> IMAGERY_ASSET
                VECTOR_ASSET in packagedAssets -> VECTOR_ASSET
                else -> error("No hay un paquete PMTiles offline incluido")
            }
            val assetPath = "$ASSET_DIRECTORY/$assetName"
            val destination = File(context.filesDir, "offline-maps/$assetName")
            if (!destination.exists() || destination.length() == 0L) {
                destination.parentFile?.mkdirs()
                val temporary = File(destination.parentFile, "${destination.name}.partial")
                context.assets.open(assetPath).use { input -> temporary.outputStream().use(input::copyTo) }
                require(temporary.length() > 127L) { "PMTiles empaquetado vacio" }
                check(temporary.renameTo(destination)) { "No se pudo publicar PMTiles local" }
            }
            val archive = PmtilesArchive(destination)
            require(archive.header.tileType != PmtilesTileType.UNKNOWN) { "Tipo de tile PMTiles no compatible" }
            val socket = ServerSocket(0, 32, InetAddress.getByName("<REDACTED_PRIVATE_IP>.1"))
            return OfflinePmtilesServer(archive, socket, assetName)
        }

        internal fun styleJson(tileType: PmtilesTileType = PmtilesTileType.MVT): String = if (tileType.isRaster) {
            rasterStyleJson()
        } else {
            vectorStyleJson()
        }

        private fun rasterStyleJson(): String = """
            {
              "version": 8,
              "name": "TRILYNK Offline Imagery",
              "sources": {
                "trilynk": {
                  "type": "raster",
                  "tiles": ["http://<REDACTED_PRIVATE_IP>.1:PORT/tiles/{z}/{x}/{y}.tile"],
                  "tileSize": 256,
                  "minzoom": 0,
                  "maxzoom": 18,
                  "bounds": [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>, <REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
                  "attribution": "Fuente de imagen declarada en el paquete offline"
                }
              },
              "layers": [
                {"id":"background","type":"background","paint":{"background-color":"#071018"}},
                {"id":"imagery","type":"raster","source":"trilynk","paint":{"raster-opacity":1.0,"raster-fade-duration":0}}
              ]
            }
        """.trimIndent()

        private fun vectorStyleJson(): String = """
            {
              "version": 8,
              "name": "TRILYNK Offline Buenos Aires",
              "sources": {
                "trilynk": {
                  "type": "vector",
                  "tiles": ["http://<REDACTED_PRIVATE_IP>.1:PORT/tiles/{z}/{x}/{y}.tile"],
                  "minzoom": 0,
                  "maxzoom": 15,
                  "bounds": [<REDACTED_COORDINATE>, <REDACTED_COORDINATE>, <REDACTED_COORDINATE>, <REDACTED_COORDINATE>],
                  "attribution": "OpenStreetMap contributors / Protomaps"
                }
              },
              "layers": [
                {"id":"background","type":"background","paint":{"background-color":"#081116"}},
                {"id":"earth","type":"fill","source":"trilynk","source-layer":"earth","paint":{"fill-color":"#17211f"}},
                {"id":"water","type":"fill","source":"trilynk","source-layer":"water","paint":{"fill-color":"#0b5268","fill-opacity":0.95}},
                {"id":"landuse","type":"fill","source":"trilynk","source-layer":"landuse","paint":{"fill-color":"#1d3c2b","fill-opacity":0.72}},
                {"id":"landcover","type":"fill","source":"trilynk","source-layer":"landcover","paint":{"fill-color":"#24482f","fill-opacity":0.45}},
                {"id":"buildings","type":"fill","source":"trilynk","source-layer":"buildings","minzoom":13,"paint":{"fill-color":"#43515a","fill-outline-color":"#6c7d86","fill-opacity":0.72}},
                {"id":"roads-casing","type":"line","source":"trilynk","source-layer":"roads","paint":{"line-color":"#10171c","line-width":["interpolate",["linear"],["zoom"],7,2,15,8]}},
                {"id":"roads","type":"line","source":"trilynk","source-layer":"roads","paint":{"line-color":"#ff9d00","line-width":["interpolate",["linear"],["zoom"],7,0.8,15,4.2]}},
                {"id":"boundaries","type":"line","source":"trilynk","source-layer":"boundaries","paint":{"line-color":"#00b8f0","line-width":1,"line-dasharray":[3,2],"line-opacity":0.6}},
                {"id":"pois","type":"circle","source":"trilynk","source-layer":"pois","minzoom":13,"paint":{"circle-radius":3,"circle-color":"#ff4757","circle-stroke-color":"#ffffff","circle-stroke-width":1}}
              ]
            }
        """.trimIndent()
    }

    private fun styleJson(): String = Companion.styleJson(archive.header.tileType).replace(":PORT/", ":${socket.localPort}/")
}
