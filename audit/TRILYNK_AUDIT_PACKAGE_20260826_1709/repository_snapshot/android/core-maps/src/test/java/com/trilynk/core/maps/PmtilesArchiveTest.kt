package com.trilynk.core.maps

import java.io.File
import kotlin.math.PI
import kotlin.math.asinh
import kotlin.math.floor
import kotlin.math.pow
import kotlin.math.tan
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PmtilesArchiveTest {
    @Test
    fun convertsZxyToPmtilesHilbertIds() {
        assertEquals(0L, PmtilesArchive.zxyToTileId(0, 0, 0))
        assertEquals(1L, PmtilesArchive.zxyToTileId(1, 0, 0))
        assertEquals(2L, PmtilesArchive.zxyToTileId(1, 0, 1))
        assertEquals(3L, PmtilesArchive.zxyToTileId(1, 1, 1))
        assertEquals(4L, PmtilesArchive.zxyToTileId(1, 1, 0))
    }

    @Test
    fun readsBundledBuenosAiresVectorTile() {
        val archiveFile = listOf(
            File("src/main/assets/trilynk/maps/buenos-aires-argentina-10km.pmtiles"),
            File("core-maps/src/main/assets/trilynk/maps/buenos-aires-argentina-10km.pmtiles"),
        ).firstOrNull(File::isFile)

        assertNotNull("El PMTiles nativo debe estar empaquetado", archiveFile)
        PmtilesArchive(requireNotNull(archiveFile)).use { archive ->
            assertTrue(archive.header.minZoom in 0..archive.header.maxZoom)
            assertEquals(PmtilesTileType.MVT, archive.header.tileType)
            val z = archive.header.maxZoom
            val n = 2.0.pow(z).toInt()
            val longitude = <REDACTED_COORDINATE>
            val latitudeRadians = <REDACTED_COORDINATE> * PI / 180.0
            val x = floor((longitude + 180.0) / 360.0 * n).toInt()
            val y = floor((1.0 - asinh(tan(latitudeRadians)) / PI) / 2.0 * n).toInt()
            val tile = archive.tile(z = z, x = x, y = y)
            assertNotNull("Debe existir un tile vectorial para Buenos Aires", tile)
            assertTrue(requireNotNull(tile).bytes.isNotEmpty())
        }
    }

    @Test
    fun mapsEverySupportedPmtilesTileType() {
        assertEquals(PmtilesTileType.MVT, PmtilesTileType.fromCode(1))
        assertEquals(PmtilesTileType.PNG, PmtilesTileType.fromCode(2))
        assertEquals(PmtilesTileType.JPEG, PmtilesTileType.fromCode(3))
        assertEquals(PmtilesTileType.WEBP, PmtilesTileType.fromCode(4))
        assertEquals(PmtilesTileType.UNKNOWN, PmtilesTileType.fromCode(99))
        assertTrue(PmtilesTileType.PNG.isRaster)
    }

    @Test
    fun buildsAStyleThatMatchesTheArchivePayload() {
        val vectorStyle = OfflinePmtilesServer.styleJson(PmtilesTileType.MVT)
        val imageryStyle = OfflinePmtilesServer.styleJson(PmtilesTileType.JPEG)

        assertTrue(vectorStyle.contains("\"type\": \"vector\""))
        assertTrue(vectorStyle.contains("source-layer"))
        assertTrue(imageryStyle.contains("\"type\": \"raster\""))
        assertTrue(imageryStyle.contains("\"id\":\"imagery\""))
        assertTrue(!imageryStyle.contains("source-layer"))
    }

    @Test
    fun rejectsCoordinatesOutsideTileMatrix() {
        val archiveFile = listOf(
            File("src/main/assets/trilynk/maps/buenos-aires-argentina-10km.pmtiles"),
            File("core-maps/src/main/assets/trilynk/maps/buenos-aires-argentina-10km.pmtiles"),
        ).first(File::isFile)

        PmtilesArchive(archiveFile).use { archive ->
            assertEquals(null, archive.tile(z = 12, x = -1, y = 0))
            assertEquals(null, archive.tile(z = 12, x = 4096, y = 0))
        }
    }
}
