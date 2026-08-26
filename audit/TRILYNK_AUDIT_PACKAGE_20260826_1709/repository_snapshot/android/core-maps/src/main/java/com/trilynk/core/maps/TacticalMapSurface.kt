package com.trilynk.core.maps

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import com.trilynk.core.model.GeoPoint
import com.trilynk.core.model.Marker

@Composable
fun TacticalMapSurface(
    markers: List<Marker>,
    localPosition: GeoPoint,
    onLongPress: (GeoPoint) -> Unit,
    modifier: Modifier = Modifier,
) {
    val density = LocalDensity.current
    Box(
        modifier = modifier
            .background(Color(0xFF0B1620))
            .pointerInput(Unit) {
                detectTapGestures(
                    onLongPress = { offset ->
                        onLongPress(offset.toGeoPoint(size.width.toFloat(), size.height.toFloat()))
                    },
                )
            },
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val grid = with(density) { 48.dp.toPx() }
            var x = 0f
            while (x < size.width) {
                drawLine(Color(0x3325D9FF), Offset(x, 0f), Offset(x, size.height), 1f)
                x += grid
            }
            var y = 0f
            while (y < size.height) {
                drawLine(Color(0x3325D9FF), Offset(0f, y), Offset(size.width, y), 1f)
                y += grid
            }
            drawCircle(Color(0xFF2EE66B), radius = 10f, center = localPosition.toOffset(size.width, size.height))
            markers.forEach { marker ->
                drawCircle(Color(0xFFFFB020), radius = 12f, center = marker.point.toOffset(size.width, size.height))
                drawCircle(Color(0xFF071018), radius = 5f, center = marker.point.toOffset(size.width, size.height))
            }
        }
        Text(
            text = "Mapa tactico local - pulsacion larga para crear marcador",
            color = Color(0xCCFFFFFF),
            modifier = Modifier.align(Alignment.BottomStart).padding(12.dp),
        )
    }
}

private fun Offset.toGeoPoint(width: Float, height: Float): GeoPoint {
    val lat = <REDACTED_COORDINATE> - (y / height.coerceAtLeast(1f)) * 180.0
    val lon = (x / width.coerceAtLeast(1f)) * 360.0 - 180.0
    return GeoPoint(lat, lon)
}

private fun GeoPoint.toOffset(width: Float, height: Float): Offset {
    val x = ((longitude + 180.0) / 360.0 * width).toFloat()
    val y = ((<REDACTED_COORDINATE> - latitude) / 180.0 * height).toFloat()
    return Offset(x, y)
}
