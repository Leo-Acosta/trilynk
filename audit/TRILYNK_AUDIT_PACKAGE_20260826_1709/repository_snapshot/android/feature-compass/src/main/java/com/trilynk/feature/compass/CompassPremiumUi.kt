package com.trilynk.feature.compass

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.trilynk.core.model.GeoPoint
import com.trilynk.core.ui.TrilynkColors
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

@Composable
fun CompassPremiumPane(
    dataSource: CompassSensorDataSource,
    entitlementProvider: EntitlementProvider,
    operatorPosition: GeoPoint?,
    targetPosition: GeoPoint?,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var reading by remember { mutableStateOf<CompassReading?>(null) }
    var orientationMode by remember { mutableStateOf(MapOrientationMode.NORTH_UP) }
    var northReference by remember { mutableStateOf(NorthReference.TRUE) }
    var nightMode by remember { mutableStateOf(false) }
    val entitlementLabel = entitlementProvider.label(FeatureEntitlement.PREMIUM_COMPASS)
    val state = compassStateFor(entitlementProvider, reading, System.currentTimeMillis())
    val effectiveReading = reading ?: demoReading()
    val target = if (operatorPosition != null && targetPosition != null) targetBearing(operatorPosition, targetPosition) else null

    DisposableEffect(dataSource, entitlementProvider) {
        if (entitlementProvider.has(FeatureEntitlement.PREMIUM_COMPASS)) {
            dataSource.start { reading = it }
        }
        onDispose { dataSource.stop() }
    }

    Column(
        modifier = modifier
            .fillMaxHeight()
            .background(if (nightMode) Color.Black else TrilynkColors.Surface)
            .border(1.dp, TrilynkColors.Outline)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Column {
                Text("COMPASS PREMIUM", color = TrilynkColors.Primary, fontWeight = FontWeight.Black)
                Text(entitlementLabel, color = TrilynkColors.Warning)
            }
            Button(
                onClick = onClose,
                colors = ButtonDefaults.buttonColors(containerColor = TrilynkColors.Surface, contentColor = Color.White),
            ) {
                Text("CERRAR")
            }
        }

        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentAlignment = Alignment.Center,
        ) {
            CompassRose(
                reading = effectiveReading,
                targetBearing = target?.bearingDegrees,
                lowBrightness = nightMode,
                modifier = Modifier.fillMaxSize(),
            )
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    "%03d".format(effectiveReading.headingDegrees.toInt()) + " " + CompassMath.cardinal(effectiveReading.headingDegrees),
                    color = Color.White,
                    fontWeight = FontWeight.Black,
                )
                Text(referenceLabel(effectiveReading), color = TrilynkColors.Muted)
            }
        }

        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            InfoTile("Estado", state.name, stateColor(state), Modifier.weight(1f))
            InfoTile("Fuente", effectiveReading.sourceLabel, TrilynkColors.Primary, Modifier.weight(1f))
            InfoTile("Declinacion", effectiveReading.declinationDegrees?.let { "%.1f".format(it) } ?: "NO DATA", TrilynkColors.Warning, Modifier.weight(1f))
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            InfoTile("Pitch", "%.1f".format(effectiveReading.pitchDegrees), Color.White, Modifier.weight(1f))
            InfoTile("Roll", "%.1f".format(effectiveReading.rollDegrees), Color.White, Modifier.weight(1f))
            InfoTile("Objetivo", target?.let { "%03d / %.0f m".format(it.bearingDegrees, it.distanceMeters) } ?: "NO CONFIG", TrilynkColors.Success, Modifier.weight(1f))
        }

        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ControlButton("NORTE ARRIBA", orientationMode == MapOrientationMode.NORTH_UP, Modifier.weight(1f)) { orientationMode = MapOrientationMode.NORTH_UP }
            ControlButton("RUMBO ARRIBA", orientationMode == MapOrientationMode.HEADING_UP, Modifier.weight(1f)) { orientationMode = MapOrientationMode.HEADING_UP }
            ControlButton("LIBRE", orientationMode == MapOrientationMode.FREE, Modifier.weight(1f)) { orientationMode = MapOrientationMode.FREE }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ControlButton("MAGNETICO", northReference == NorthReference.MAGNETIC, Modifier.weight(1f)) { northReference = NorthReference.MAGNETIC }
            ControlButton("VERDADERO", northReference == NorthReference.TRUE, Modifier.weight(1f)) { northReference = NorthReference.TRUE }
            ControlButton("MODO NOCHE", nightMode, Modifier.weight(1f)) { nightMode = !nightMode }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ActionButton("RECENTRAR", Modifier.weight(1f))
            ActionButton("CALIBRAR", Modifier.weight(1f))
            ActionButton("SELECCIONAR OBJETIVO", Modifier.weight(1f))
            ActionButton("PANTALLA COMPLETA", Modifier.weight(1f))
        }

        if (state == CompassState.ACTIVE_LOW_ACCURACY || state == CompassState.CALIBRATION_REQUIRED || state == CompassState.MAGNETIC_INTERFERENCE) {
            WarningPanel("Precision baja o posible interferencia. Calibre con movimiento en forma de ocho y aleje fuentes magneticas.")
        }
    }
}

@Composable
fun CompassSplitView(
    mapContent: @Composable () -> Unit,
    compassContent: @Composable () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.weight(1f).fillMaxHeight()) { mapContent() }
        Box(Modifier.weight(1f).fillMaxHeight()) { compassContent() }
    }
}

@Composable
private fun CompassRose(
    reading: CompassReading,
    targetBearing: Float?,
    lowBrightness: Boolean,
    modifier: Modifier,
) {
    val primary = if (lowBrightness) TrilynkColors.Primary.copy(alpha = 0.55f) else TrilynkColors.Primary
    Canvas(modifier) {
        val radius = min(size.width, size.height) * 0.42f
        val center = Offset(size.width / 2f, size.height / 2f)
        drawCircle(Color.Transparent, radius, center, style = Stroke(width = 2.dp.toPx()))
        drawCircle(primary.copy(alpha = 0.7f), radius, center, style = Stroke(width = 2.dp.toPx()))
        for (degree in 0 until 360 step 5) {
            drawTick(center, radius, degree, reading.headingDegrees, degree % 30 == 0, primary)
        }
        listOf(0 to "N", 45 to "NE", 90 to "E", 135 to "SE", 180 to "S", 225 to "SO", 270 to "O", 315 to "NO").forEach {
            drawLabel(center, radius * 0.78f, it.first - reading.headingDegrees, it.second, if (it.second == "N") TrilynkColors.Danger else Color.White)
        }
        drawLine(TrilynkColors.Danger, center, Offset(center.x, center.y - radius * 0.74f), 4.dp.toPx())
        targetBearing?.let {
            val angle = (it - reading.headingDegrees - 90f).toRadians()
            val end = Offset(center.x + cos(angle) * radius * 0.62f, center.y + sin(angle) * radius * 0.62f)
            drawLine(TrilynkColors.Success, center, end, 5.dp.toPx())
            drawCircle(TrilynkColors.Success, 8.dp.toPx(), end)
        }
    }
}

private fun DrawScope.drawTick(center: Offset, radius: Float, degree: Int, heading: Float, major: Boolean, color: Color) {
    val angle = (degree - heading - 90f).toRadians()
    val outer = Offset(center.x + cos(angle) * radius, center.y + sin(angle) * radius)
    val innerRadius = radius - if (major) 18.dp.toPx() else 8.dp.toPx()
    val inner = Offset(center.x + cos(angle) * innerRadius, center.y + sin(angle) * innerRadius)
    drawLine(color.copy(alpha = if (major) 0.9f else 0.38f), inner, outer, if (major) 2.dp.toPx() else 1.dp.toPx())
}

private fun DrawScope.drawLabel(center: Offset, radius: Float, degree: Float, label: String, color: Color) {
    val angle = (degree - 90f).toRadians()
    val point = Offset(center.x + cos(angle) * radius, center.y + sin(angle) * radius)
    drawContext.canvas.nativeCanvas.drawText(
        label,
        point.x,
        point.y,
        android.graphics.Paint().apply {
            this.color = color.toArgb()
            textAlign = android.graphics.Paint.Align.CENTER
            textSize = 18.dp.toPx()
            isFakeBoldText = true
        },
    )
}

@Composable
private fun InfoTile(label: String, value: String, color: Color, modifier: Modifier) {
    Column(
        modifier = modifier
            .height(58.dp)
            .background(TrilynkColors.Rail)
            .border(1.dp, TrilynkColors.Outline)
            .padding(8.dp),
    ) {
        Text(label, color = TrilynkColors.Muted)
        Text(value, color = color, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun ControlButton(label: String, active: Boolean, modifier: Modifier, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        modifier = modifier.height(48.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = if (active) TrilynkColors.Primary else TrilynkColors.Surface,
            contentColor = if (active) Color.Black else Color.White,
        ),
    ) {
        Text(label)
    }
}

@Composable
private fun ActionButton(label: String, modifier: Modifier) {
    Button(
        onClick = {},
        modifier = modifier.height(48.dp),
        colors = ButtonDefaults.buttonColors(containerColor = TrilynkColors.Surface, contentColor = Color.White),
    ) {
        Text(label)
    }
}

@Composable
private fun WarningPanel(text: String) {
    Text(
        text,
        color = TrilynkColors.Warning,
        modifier = Modifier
            .fillMaxWidth()
            .background(Color(0x33222200), RoundedCornerShape(4.dp))
            .border(1.dp, TrilynkColors.Warning, RoundedCornerShape(4.dp))
            .padding(10.dp),
    )
}

private fun demoReading(): CompassReading = CompassReading(
    headingDegrees = 27f,
    pitchDegrees = 0f,
    rollDegrees = 0f,
    accuracyDegrees = null,
    northReference = NorthReference.MAGNETIC,
    declinationDegrees = null,
    state = CompassState.DEMO,
    sourceLabel = "DEMO",
    capturedAtMillis = System.currentTimeMillis(),
)

private fun referenceLabel(reading: CompassReading): String =
    if (reading.northReference == NorthReference.TRUE) "NORTE VERDADERO" else "NORTE MAGNETICO"

private fun stateColor(state: CompassState): Color = when (state) {
    CompassState.ACTIVE_OPTIMAL -> TrilynkColors.Success
    CompassState.ACTIVE_LOW_ACCURACY,
    CompassState.CALIBRATION_REQUIRED,
    CompassState.MAGNETIC_INTERFERENCE,
    CompassState.GPS_COURSE_FALLBACK,
    CompassState.STALE_DATA -> TrilynkColors.Warning
    CompassState.NO_SENSOR,
    CompassState.ENTITLEMENT_REQUIRED -> TrilynkColors.Danger
    CompassState.LOADING,
    CompassState.DEMO -> TrilynkColors.Primary
}

private fun Color.toArgb(): Int = android.graphics.Color.argb(
    (alpha * 255).toInt(),
    (red * 255).toInt(),
    (green * 255).toInt(),
    (blue * 255).toInt(),
)

private fun Float.toRadians(): Float = (this * Math.PI / 180.0).toFloat()
