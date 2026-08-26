package com.trilynk.core.maps

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import com.trilynk.core.model.GeoPoint
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.PropertyFactory.circleColor
import org.maplibre.android.style.layers.PropertyFactory.circleRadius
import org.maplibre.android.style.layers.PropertyFactory.circleStrokeColor
import org.maplibre.android.style.layers.PropertyFactory.circleStrokeWidth
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Point

@Composable
fun NativeOfflineMapSurface(
    position: GeoPoint?,
    centerRequestKey: Int = 0,
    onLongPress: (GeoPoint) -> Unit,
    onRuntimeState: (OfflineMapRuntimeState) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    var server by remember { mutableStateOf<OfflinePmtilesServer?>(null) }
    var failure by remember { mutableStateOf<String?>(null) }
    val mapHolder = remember { arrayOfNulls<MapView>(1) }
    val lastCenterRequest = remember { intArrayOf(0) }

    LaunchedEffect(Unit) {
        onRuntimeState(OfflineMapRuntimeState(OfflineMapRuntimeStatus.LOADING, "Preparando PMTiles local"))
        runCatching { OfflinePmtilesServer.open(context.applicationContext) }
            .onSuccess {
                server = it
                onRuntimeState(
                    OfflineMapRuntimeState(
                        OfflineMapRuntimeStatus.ACTIVE,
                        if (it.dataKind == OfflineMapDataKind.IMAGERY) {
                            "Imagen offline activa · ${it.sourceName}"
                        } else {
                            "Cartografia vectorial offline activa · ${it.sourceName}"
                        },
                        it.styleUri,
                        it.dataKind,
                    ),
                )
            }
            .onFailure {
                failure = it.message ?: it::class.java.simpleName
                onRuntimeState(OfflineMapRuntimeState(OfflineMapRuntimeStatus.ERROR, failure!!))
            }
    }

    DisposableEffect(Unit) {
        onDispose {
            mapHolder[0]?.onStop()
            mapHolder[0]?.onDestroy()
            server?.close()
        }
    }

    val active = server
    if (active == null || failure != null) return
    AndroidView(
        modifier = modifier,
        factory = { viewContext ->
            MapLibre.getInstance(viewContext)
            MapView(viewContext).apply {
                mapHolder[0] = this
                onCreate(null)
                onStart()
                getMapAsync { map ->
                    map.cameraPosition = CameraPosition.Builder()
                        .target(position?.let { LatLng(it.latitude, it.longitude) } ?: LatLng(<REDACTED_COORDINATE>, <REDACTED_COORDINATE>))
                        .zoom(12.4)
                        .build()
                    map.setStyle(Style.Builder().fromUri(active.styleUri)) { style ->
                        val source = GeoJsonSource(OPERATOR_SOURCE, operatorFeatures(position))
                        style.addSource(source)
                        style.addLayer(
                            CircleLayer(OPERATOR_LAYER, OPERATOR_SOURCE).withProperties(
                                circleColor(Color(0xFF5CD600).toArgb()),
                                circleRadius(7f),
                                circleStrokeColor(Color.White.toArgb()),
                                circleStrokeWidth(2f),
                            ),
                        )
                    }
                    map.addOnMapLongClickListener { coordinate ->
                        onLongPress(GeoPoint(coordinate.latitude, coordinate.longitude))
                        true
                    }
                }
            }
        },
        update = { mapView ->
            mapView.getMapAsync { map ->
                map.style?.getSourceAs<GeoJsonSource>(OPERATOR_SOURCE)?.setGeoJson(operatorFeatures(position))
                if (centerRequestKey > lastCenterRequest[0]) {
                    lastCenterRequest[0] = centerRequestKey
                    map.cameraPosition = CameraPosition.Builder()
                        .target(position?.let { LatLng(it.latitude, it.longitude) } ?: LatLng(<REDACTED_COORDINATE>, <REDACTED_COORDINATE>))
                        .zoom(map.cameraPosition.zoom.coerceAtLeast(12.4))
                        .build()
                }
            }
        },
    )
}

private fun operatorFeatures(position: GeoPoint?): FeatureCollection = FeatureCollection.fromFeatures(
    position?.let { arrayOf(Feature.fromGeometry(Point.fromLngLat(it.longitude, it.latitude))) } ?: emptyArray(),
)

private const val OPERATOR_SOURCE = "trilynk-operator-source"
private const val OPERATOR_LAYER = "trilynk-operator-layer"
