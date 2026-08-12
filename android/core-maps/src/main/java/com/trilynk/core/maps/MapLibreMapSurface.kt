package com.trilynk.core.maps

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import com.trilynk.core.model.GeoPoint
import com.trilynk.core.model.Marker
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style

@Composable
fun MapLibreMapSurface(
    markers: List<Marker>,
    viewport: MapViewport,
    styleSource: MapStyleSource,
    onLongPress: (GeoPoint) -> Unit,
    modifier: Modifier = Modifier,
) {
    val mapViewHolder = remember { arrayOfNulls<MapView>(1) }
    DisposableEffect(Unit) {
        onDispose {
            mapViewHolder[0]?.onStop()
            mapViewHolder[0]?.onDestroy()
        }
    }
    AndroidView(
        modifier = modifier,
        factory = { context ->
            MapLibre.getInstance(context)
            MapView(context).apply {
                mapViewHolder[0] = this
                onCreate(null)
                onStart()
                getMapAsync { map ->
                    map.cameraPosition = CameraPosition.Builder()
                        .target(LatLng(viewport.center.latitude, viewport.center.longitude))
                        .zoom(viewport.zoom)
                        .build()
                    map.setStyle(Style.Builder().fromUri(styleSource.uri))
                    map.addOnMapLongClickListener { latLng ->
                        onLongPress(GeoPoint(latLng.latitude, latLng.longitude))
                        true
                    }
                }
            }
        },
        update = { mapView ->
            mapView.getMapAsync { map ->
                map.cameraPosition = CameraPosition.Builder()
                    .target(LatLng(viewport.center.latitude, viewport.center.longitude))
                    .zoom(viewport.zoom)
                    .build()
                if (markers.isNotEmpty()) {
                    // Marker rendering will move to symbol layers after the build toolchain is available.
                }
            }
        },
    )
}
