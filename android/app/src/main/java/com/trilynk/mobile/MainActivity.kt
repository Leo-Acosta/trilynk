package com.trilynk.mobile

import android.Manifest
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.compose.setContent
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.trilynk.core.database.InMemoryMissionRepository
import com.trilynk.core.database.MissionRepository
import com.trilynk.core.model.GeoArea
import com.trilynk.core.model.GeoPoint
import com.trilynk.core.model.LocationSource
import com.trilynk.core.model.Mission
import com.trilynk.core.model.MissionMember
import com.trilynk.core.model.MissionRole
import com.trilynk.core.model.MissionStateMachine
import com.trilynk.core.model.MissionStatus
import com.trilynk.core.model.MissionTeam
import com.trilynk.core.model.NetworkPolicy
import com.trilynk.core.model.OperationalLifecycleDecision
import com.trilynk.core.model.OperationalLifecycleInput
import com.trilynk.core.model.OperationalLifecyclePolicy
import com.trilynk.core.model.OperationalLifecycleState
import com.trilynk.core.ui.TrilynkColors
import com.trilynk.core.ui.TrilynkTheme
import com.trilynk.feature.compass.CompassPremiumPane
import com.trilynk.feature.compass.CompassSplitView
import com.trilynk.feature.compass.FakeEntitlementProvider
import com.trilynk.mobile.hardware.FieldHardwareBridge
import com.trilynk.mobile.hardware.FieldHardwareSnapshot
import com.trilynk.module.audio.HardwarePermissionState
import com.trilynk.module.location.FieldLocationStatus
import java.time.Instant

class MainActivity : ComponentActivity() {
    private lateinit var hardwareBridge: FieldHardwareBridge
    private var hardwareSnapshot by mutableStateOf<FieldHardwareSnapshot?>(null)
    private var authenticatedOperationalSession = false
    private var lifecycleDecision: OperationalLifecycleDecision = OperationalLifecyclePolicy.evaluate(
        OperationalLifecycleInput(
            state = OperationalLifecycleState.PROCESS_RESTART,
            authenticatedSession = false,
        ),
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        hardwareBridge = FieldHardwareBridge(this)
        val permissionLauncher = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            hardwareBridge.refreshPermissions()
        }
        setContent {
            TrilynkTheme {
                TrilynkCommandApp(
                    hardware = hardwareSnapshot,
                    compassDataSource = remember { hardwareBridge.compassDataSource() },
                    onRequestHardware = {
                        permissionLauncher.launch(
                            arrayOf(
                                Manifest.permission.ACCESS_FINE_LOCATION,
                                Manifest.permission.ACCESS_COARSE_LOCATION,
                                Manifest.permission.CAMERA,
                                Manifest.permission.RECORD_AUDIO,
                            ),
                        )
                    },
                )
            }
        }
    }

    override fun onStart() {
        super.onStart()
        lifecycleDecision = OperationalLifecyclePolicy.evaluate(
            OperationalLifecycleInput(
                state = OperationalLifecycleState.ACTIVE,
                authenticatedSession = authenticatedOperationalSession,
            ),
        )
        hardwareBridge.start { hardwareSnapshot = it }
    }

    override fun onStop() {
        hardwareBridge.stop()
        lifecycleDecision = OperationalLifecyclePolicy.evaluate(
            OperationalLifecycleInput(
                state = OperationalLifecycleState.BACKGROUND,
                authenticatedSession = authenticatedOperationalSession,
            ),
        )
        super.onStop()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("trilynk.lifecycle.reason", lifecycleDecision.reason)
        super.onSaveInstanceState(outState)
    }
}

private enum class Section(val label: String) {
    Setup("CONFIGURACION"),
    Plan("PLAN"),
    Map("MAPA"),
    Messages("MENSAJES"),
    Video("VIDEO"),
    Links("ENLACES"),
    Drones("DRONES"),
    Modules("MODULOS"),
    Sos("SOS"),
}

private data class AppState(
    val active: Section = Section.Setup,
    val missionStep: Int = 1,
    val missionStatus: String = "BORRADOR",
    val statusLine: String = "DEMO: shell Android alineado al prompt maestro",
    val sosActive: Boolean = false,
)

private val AppStateSaver = listSaver<AppState, Any>(
    save = { listOf(it.active.name, it.missionStep) },
    restore = { values ->
        val active = runCatching { Section.valueOf(values[0] as String) }.getOrDefault(Section.Setup)
        val step = (values.getOrNull(1) as? Number)?.toInt()?.coerceIn(1, 6) ?: 1
        AppState(
            active = active,
            missionStep = step,
            statusLine = "Vista restaurada tras cambio de orientacion; estado operativo recargado de forma segura",
        )
    },
)

@Composable
private fun TrilynkCommandApp(
    hardware: FieldHardwareSnapshot?,
    compassDataSource: com.trilynk.feature.compass.CompassSensorDataSource,
    onRequestHardware: () -> Unit,
) {
    var state by rememberSaveable(stateSaver = AppStateSaver) { mutableStateOf(AppState()) }
    val missionRepository: MissionRepository = remember { InMemoryMissionRepository(demoMission()) }
    var mission by remember { mutableStateOf(missionRepository.loadDraft() ?: demoMission()) }
    var compassSplit by rememberSaveable { mutableStateOf(false) }

    val onSelectSection: (Section) -> Unit = { section ->
        state = state.copy(
            active = section,
            statusLine = "Vista ${section.label}: datos DEMO/SIMULADOS",
        )
    }

    val operationalContent: @Composable (Modifier) -> Unit = { modifier ->
        Column(modifier = modifier) {
            TopBar(
                title = titleFor(state.active),
                statusLine = state.statusLine,
                gpsStatus = hardware?.location?.status?.name ?: "INICIANDO",
            )
            HardwareStatusStrip(hardware = hardware, onRequestHardware = onRequestHardware)
            Spacer(Modifier.height(10.dp))
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                when (state.active) {
                    Section.Setup -> SetupScreen(
                        state = state,
                        onStep = { step -> state = state.copy(missionStep = step, statusLine = "Etapa $step seleccionada") },
                        onSave = {
                            missionRepository.saveDraft(mission)
                            state = state.copy(statusLine = "Borrador guardado en repositorio local DEMO")
                        },
                        onValidate = {
                            val (validatedMission, validation) = MissionStateMachine.validateDraft(mission)
                            mission = validatedMission
                            state = state.copy(
                                missionStatus = validatedMission.status.name,
                                statusLine = if (validation.isValid) {
                                    "Mision validada: READY"
                                } else {
                                    "Validacion con ${validation.issues.size} pendientes"
                                },
                            )
                        },
                        onActivate = {
                            runCatching { MissionStateMachine.activate(mission) }
                                .onSuccess { activeMission ->
                                    mission = activeMission
                                    missionRepository.saveActive(activeMission)
                                    state = state.copy(active = Section.Plan, missionStatus = activeMission.status.name, statusLine = "Mision activa; abriendo PLAN")
                                }
                                .onFailure {
                                    state = state.copy(statusLine = "Activacion bloqueada: validar mision primero")
                                }
                        },
                    )
                    Section.Plan -> PlanScreen { state = state.copy(statusLine = it) }
                    Section.Map -> if (compassSplit) {
                        CompassSplitView(
                            mapContent = { MapScreen(onCompass = {}) },
                            compassContent = {
                                val entitlementProvider = remember { FakeEntitlementProvider(enabled = true) }
                                val operatorPosition = hardware?.location?.reading?.let {
                                    GeoPoint(it.latitude, it.longitude, it.altitudeMeters ?: 0.0)
                                }
                                CompassPremiumPane(
                                    dataSource = compassDataSource,
                                    entitlementProvider = entitlementProvider,
                                    operatorPosition = operatorPosition,
                                    targetPosition = GeoPoint(-34.6100, -58.3900),
                                    onClose = { compassSplit = false },
                                )
                            },
                        )
                    } else {
                        MapScreen(onCompass = { compassSplit = true })
                    }
                    Section.Messages -> MessagesScreen { state = state.copy(active = Section.Video, statusLine = "Video abierto desde Mensajes") }
                    Section.Video -> VideoScreen()
                    Section.Links -> LinksScreen()
                    Section.Drones -> DronesScreen { state = state.copy(statusLine = it) }
                    Section.Modules -> ModulesScreen { state = state.copy(statusLine = it) }
                    Section.Sos -> SosScreen(
                        active = state.sosActive,
                        onStart = { state = state.copy(sosActive = true, statusLine = "SOS DEMO activo con acuses simulados") },
                        onCancel = { state = state.copy(sosActive = false, statusLine = "SOS DEMO cancelado con motivo registrado") },
                    )
                }
            }
            Spacer(Modifier.height(10.dp))
            NetworkStatusBar()
        }
    }

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(TrilynkColors.Background)
            .padding(12.dp),
    ) {
        if (maxWidth < 700.dp) {
            Column(modifier = Modifier.fillMaxSize()) {
                CompactNavigationBar(active = state.active, sosActive = state.sosActive, onSelect = onSelectSection)
                Spacer(Modifier.height(8.dp))
                operationalContent(Modifier.weight(1f).fillMaxWidth())
            }
        } else {
            Row(modifier = Modifier.fillMaxSize()) {
                NavigationRail(active = state.active, sosActive = state.sosActive, onSelect = onSelectSection)
                Spacer(Modifier.width(12.dp))
                operationalContent(Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun CompactNavigationBar(active: Section, sosActive: Boolean, onSelect: (Section) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(52.dp)
            .background(TrilynkColors.Rail)
            .border(1.dp, TrilynkColors.Outline)
            .horizontalScroll(rememberScrollState())
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Section.entries.forEach { section ->
            val isSos = section == Section.Sos
            val selected = active == section
            val color = when {
                isSos && sosActive -> TrilynkColors.Danger
                selected -> TrilynkColors.ActivePanel
                else -> TrilynkColors.Surface
            }
            TextButton(
                onClick = { onSelect(section) },
                modifier = Modifier
                    .height(42.dp)
                    .background(color)
                    .border(1.dp, if (isSos) TrilynkColors.Danger else if (selected) TrilynkColors.Primary else TrilynkColors.Outline),
                colors = ButtonDefaults.textButtonColors(contentColor = if (isSos) Color.White else TrilynkColors.Muted),
            ) {
                Text(section.label, maxLines = 1, fontWeight = FontWeight.Bold)
            }
        }
    }
}

private fun demoMission(): Mission {
    val member = MissionMember(displayName = "Operador Alfa", role = MissionRole.OPERATOR)
    val now = Instant.parse("2026-08-12T10:30:00Z")
    return Mission(
        name = "Operacion Condor 01",
        code = "CONDOR-01",
        operationType = "BUSQUEDA Y ASISTENCIA",
        coordinatorUserId = "admin-01",
        startAt = now,
        endAt = now.plusSeconds(4 * 60 * 60),
        members = listOf(member),
        teams = listOf(MissionTeam(name = "Equipo Alfa", memberIds = listOf(member.id))),
        geoArea = GeoArea(
            center = GeoPoint(-34.6037, -58.3816),
            radiusMeters = 3200.0,
            source = LocationSource.SIMULATED,
            capturedAt = now,
            accuracyMeters = 6.0,
        ),
        networkPolicy = NetworkPolicy(halowEnabled = true, loraEnabled = true, backhaulEnabled = true),
        status = MissionStatus.DRAFT,
    )
}

@Composable
private fun NavigationRail(active: Section, sosActive: Boolean, onSelect: (Section) -> Unit) {
    Column(
        modifier = Modifier
            .width(188.dp)
            .fillMaxHeight()
            .background(TrilynkColors.Rail)
            .border(1.dp, TrilynkColors.Outline),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text("TRILYNK", color = Color.White, fontWeight = FontWeight.Black)
            Text("Tres redes. Una sola operacion.", color = TrilynkColors.Muted, style = MaterialTheme.typography.bodySmall)
        }
        Section.entries.forEach { section ->
            val isSos = section == Section.Sos
            val selected = active == section
            val border = when {
                isSos -> TrilynkColors.Danger
                selected -> TrilynkColors.Primary
                else -> TrilynkColors.Outline
            }
            val background = when {
                isSos && sosActive -> TrilynkColors.Danger
                selected -> TrilynkColors.ActivePanel
                else -> TrilynkColors.Surface
            }
            Row(
                modifier = Modifier
                    .padding(horizontal = 10.dp)
                    .height(if (isSos) 58.dp else 52.dp)
                    .fillMaxWidth()
                    .background(background, RoundedCornerShape(4.dp))
                    .border(1.dp, border, RoundedCornerShape(4.dp))
                    .clickable { onSelect(section) }
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(iconFor(section), color = if (isSos) Color.White else TrilynkColors.Primary, fontWeight = FontWeight.Bold)
                Spacer(Modifier.width(10.dp))
                Text(section.label, color = Color.White, fontWeight = FontWeight.SemiBold, maxLines = 1)
            }
        }
        Spacer(Modifier.weight(1f))
        Text(
            "SEGURO",
            color = TrilynkColors.Success,
            modifier = Modifier.padding(14.dp),
            fontWeight = FontWeight.Bold,
        )
    }
}

@Composable
private fun TopBar(title: String, statusLine: String, gpsStatus: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(66.dp)
            .background(TrilynkColors.Rail)
            .border(1.dp, TrilynkColors.Outline)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column {
            Text(title, color = TrilynkColors.Primary, fontWeight = FontWeight.Black)
            Text(statusLine, color = TrilynkColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            StatusBadge("GPS $gpsStatus", if (gpsStatus == "LIVE") TrilynkColors.Success else TrilynkColors.Warning)
            StatusBadge("10:24", Color.White)
            StatusBadge("DEMO", TrilynkColors.Warning)
        }
    }
}

@Composable
private fun HardwareStatusStrip(hardware: FieldHardwareSnapshot?, onRequestHardware: () -> Unit) {
    val location = hardware?.location
    val camera = hardware?.media?.camera ?: HardwarePermissionState.REQUIRED
    val microphone = hardware?.media?.microphone ?: HardwarePermissionState.REQUIRED
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(TrilynkColors.Surface)
            .border(1.dp, TrilynkColors.Outline)
            .padding(horizontal = 10.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        StatusBadge("GPS ${location?.status?.name ?: "INICIANDO"}", statusColor(location?.status))
        StatusBadge("BRUJULA ${hardware?.compass?.state?.name ?: "SIN LECTURA"}", statusColor(location?.status))
        StatusBadge("CAMARA ${camera.name}", if (camera == HardwarePermissionState.GRANTED) TrilynkColors.Success else TrilynkColors.Warning)
        StatusBadge("MIC ${microphone.name}", if (microphone == HardwarePermissionState.GRANTED) TrilynkColors.Success else TrilynkColors.Warning)
        Spacer(Modifier.weight(1f))
        if (location?.status == FieldLocationStatus.PERMISSION_REQUIRED ||
            camera == HardwarePermissionState.REQUIRED || microphone == HardwarePermissionState.REQUIRED
        ) {
            Button(onClick = onRequestHardware, colors = ButtonDefaults.buttonColors(containerColor = TrilynkColors.Primary)) {
                Text("ACTIVAR HARDWARE", color = Color.Black, fontWeight = FontWeight.Bold)
            }
        }
    }
}

private fun statusColor(status: FieldLocationStatus?): Color = when (status) {
    FieldLocationStatus.LIVE -> TrilynkColors.Success
    FieldLocationStatus.DEGRADED, FieldLocationStatus.STALE, FieldLocationStatus.ACQUIRING -> TrilynkColors.Warning
    FieldLocationStatus.LOST, FieldLocationStatus.ERROR, FieldLocationStatus.PROVIDER_DISABLED -> TrilynkColors.Danger
    else -> TrilynkColors.Muted
}

@Composable
private fun SetupScreen(
    state: AppState,
    onStep: (Int) -> Unit,
    onSave: () -> Unit,
    onValidate: () -> Unit,
    onActivate: () -> Unit,
) {
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("DATOS", "EQUIPOS", "MAPA Y ZONA", "REDES", "SEGURIDAD", "REVISION").forEachIndexed { index, label ->
                StepButton(index + 1, label, selected = state.missionStep == index + 1) { onStep(index + 1) }
            }
        }
        Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Panel(title = "IDENTIDAD", modifier = Modifier.weight(2f)) {
                LabeledField("Nombre de la mision", "OPERACION CONDOR 01")
                LabeledField("Codigo", "CONDOR-01")
                LabeledField("Tipo", "BUSQUEDA Y ASISTENCIA")
                LabeledField("Coordinador", "ADMIN 01")
                LabeledField("Estado", state.missionStatus)
            }
            Panel(title = "RESUMEN DE MISION", modifier = Modifier.weight(1f)) {
                Metric("Operadores", "12", TrilynkColors.Primary)
                Metric("Equipos", "3", TrilynkColors.Success)
                Metric("Relays", "4", TrilynkColors.Warning)
                Metric("Drones", "1", TrilynkColors.Warning)
                Metric("Certificados", "VALIDOS", TrilynkColors.Success)
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ActionButton("GUARDAR BORRADOR", TrilynkColors.Surface, onSave)
            ActionButton("VALIDAR MISION", TrilynkColors.Primary, onValidate)
            ActionButton("ACTIVAR MISION", TrilynkColors.Success, onActivate)
        }
    }
}

@Composable
private fun PlanScreen(onAction: (String) -> Unit) {
    Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        TacticalMapDemo(Modifier.weight(2.2f), showRoute = true, alert = false)
        Panel("PLAN: RUTA NORTE", Modifier.weight(1f)) {
            Metric("Distancia", "8.6 km", TrilynkColors.Primary)
            Metric("Tiempo", "2 h 10 min", Color.White)
            Metric("Puntos", "5", Color.White)
            Metric("Desnivel", "420 m", Color.White)
            Spacer(Modifier.height(12.dp))
            ActionButton("GUARDAR PLAN", TrilynkColors.Primary) { onAction("Plan guardado localmente DEMO") }
            ActionButton("COMPARTIR", TrilynkColors.Surface) { onAction("Compartir requiere confirmacion DEMO") }
            ActionButton("PUBLICAR CoT", TrilynkColors.Surface) { onAction("CoT no configurado; evento simulado") }
        }
    }
}

@Composable
private fun MapScreen(onCompass: () -> Unit = {}) {
    Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        TacticalMapDemo(Modifier.weight(2.4f), showRoute = true, alert = true, onCompass = onCompass)
        Panel("RESUMEN OPERATIVO", Modifier.weight(0.9f)) {
            Metric("Operadores", "12", TrilynkColors.Primary)
            Metric("Alertas", "1", TrilynkColors.Warning)
            Metric("Drones", "1", TrilynkColors.Warning)
            Metric("Relays", "4", TrilynkColors.Success)
            Spacer(Modifier.height(16.dp))
            Metric("HaLow", "CONECTADO", TrilynkColors.Success)
            Metric("LoRa", "DISPONIBLE", TrilynkColors.Warning)
            Metric("5G", "EN LINEA", TrilynkColors.Primary)
        }
    }
}

@Composable
private fun MessagesScreen(onVideo: () -> Unit) {
    Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Panel("CONVERSACIONES", Modifier.weight(0.9f)) {
            Conversation("Equipo Alfa", "Base: punto de reunion confirmado.", true)
            Conversation("Equipo Bravo", "Recibido, llegada en 12 min.", false)
            Conversation("Coordinacion", "Informe actualizado.", false)
        }
        Panel("CANAL: EQUIPO ALFA", Modifier.weight(1.6f)) {
            ChatBubble("Base", "Punto de reunion confirmado.", TrilynkColors.Primary)
            ChatBubble("Bravo 2", "Recibido, llegada en 12 min.", TrilynkColors.Success)
            OutlinedTextField(value = "", onValueChange = {}, label = { Text("Enviar mensaje DEMO") })
        }
        Panel("PTT", Modifier.weight(0.8f)) {
            BigCircle("MIC")
            ActionButton("LLAMADA", TrilynkColors.Primary) {}
            ActionButton("VIDEO", TrilynkColors.Surface, onVideo)
            Text("LoRa: solo texto, posicion y SOS", color = TrilynkColors.Warning)
        }
    }
}

@Composable
private fun VideoScreen() {
    Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Panel("VIDEO EN VIVO", Modifier.weight(2f)) {
            VideoPlaceholder()
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ActionButton("CAPTURA", TrilynkColors.Surface) {}
                ActionButton("GRABAR", TrilynkColors.Danger) {}
                ActionButton("AUDIO", TrilynkColors.Surface) {}
                ActionButton("HABLAR", TrilynkColors.Surface) {}
            }
        }
        Panel("DATOS DEL ENLACE", Modifier.weight(0.9f)) {
            Metric("Ruta activa", "HaLow", TrilynkColors.Success)
            Metric("Bitrate", "4.8 Mbps DEMO", TrilynkColors.Success)
            Metric("Latencia", "62 ms DEMO", TrilynkColors.Success)
            Metric("LoRa", "SIN AUDIO NI VIDEO", TrilynkColors.Warning)
        }
    }
}

@Composable
private fun LinksScreen() {
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            LinkCard("RED 1 - HaLow", "PRINCIPAL", TrilynkColors.Success, Modifier.weight(1f))
            LinkCard("RED 2 - LoRa", "RESPALDO", TrilynkColors.Warning, Modifier.weight(1f))
            LinkCard("RED 3 - 5G / SATELITE", "BACKHAUL", TrilynkColors.Backhaul, Modifier.weight(1f))
        }
        Panel("POLITICA DE TRAFICO", Modifier.weight(1f)) {
            RoutingRow("SOS", "HaLow principal", "LoRa respaldo", "Backhaul replica")
            RoutingRow("Posicion", "IP tiempo real", "LoRa reducida", "Backhaul")
            RoutingRow("Mensajes", "IP tiempo real", "Breves", "Backhaul")
            RoutingRow("Audio", "IP", "-", "Backhaul")
            RoutingRow("Video", "IP", "-", "Backhaul")
            RoutingRow("Control drones", "IP autorizado", "-", "Autorizado")
        }
    }
}

@Composable
private fun DronesScreen(onAction: (String) -> Unit) {
    Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Panel("DRON AIRE 01 - SIMULADO", Modifier.weight(2f)) {
            VideoPlaceholder()
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ActionButton("RTH", TrilynkColors.Warning) { onAction("RTH requiere confirmacion; SIMULADO") }
                ActionButton("PAUSAR MISION", TrilynkColors.Primary) { onAction("Pausa de mision simulada") }
                ActionButton("ATERRIZAR", TrilynkColors.Warning) { onAction("Aterrizaje requiere confirmacion; SIMULADO") }
            }
        }
        Panel("TELEMETRIA", Modifier.weight(0.8f)) {
            Metric("Altura", "84 m", TrilynkColors.Success)
            Metric("Velocidad", "12 km/h", TrilynkColors.Success)
            Metric("Bateria", "76%", TrilynkColors.Success)
            Metric("GPS", "18", Color.White)
            Metric("Geofence", "ACTIVA", TrilynkColors.Success)
            Metric("LoRa", "SIN VIDEO NI CONTROL", TrilynkColors.Warning)
        }
    }
}

@Composable
private fun ModulesScreen(onAction: (String) -> Unit) {
    Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Column(Modifier.weight(2f).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            ModuleCard("CARTOGRAFIA AVANZADA", "INSTALADO", "Capas, importacion y mapas offline.", TrilynkColors.Success)
            ModuleCard("VIDEO MULTIFUENTE", "INSTALADO", "Camaras y transmisiones IP.", TrilynkColors.Success)
            ModuleCard("INTEGRACION DE DRONES", "INSTALADO", "Telemetria y video en tiempo real simulado.", TrilynkColors.Warning)
            ModuleCard("INTEROPERABILIDAD CoT", "DISPONIBLE", "Intercambio de eventos geograficos.", TrilynkColors.Primary)
        }
        Panel("GESTION DE MODULOS", Modifier.weight(0.9f)) {
            Metric("Modulos activos", "3", TrilynkColors.Success)
            Metric("Disponibles", "1", TrilynkColors.Primary)
            Metric("Firma digital", "VALIDA DEMO", TrilynkColors.Success)
            ActionButton("IMPORTAR PAQUETE FIRMADO", TrilynkColors.Primary) {
                onAction("Importacion dinamica fuera del MVP; manifiesto simulado verificado")
            }
        }
    }
}

@Composable
private fun SosScreen(active: Boolean, onStart: () -> Unit, onCancel: () -> Unit) {
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(78.dp)
                .background(if (active) TrilynkColors.Danger else TrilynkColors.Surface)
                .border(1.dp, TrilynkColors.Danger)
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(if (active) "SOS ACTIVO" else "SOS DEMO LISTO", color = Color.White, fontWeight = FontWeight.Black)
            Text("OPERADOR BRAVO 2", color = Color.White)
            Text("10:24:18", color = Color.White)
        }
        Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            TacticalMapDemo(Modifier.weight(1.4f), showRoute = false, alert = true)
            Panel("TIPO DE AYUDA", Modifier.weight(1f)) {
                ActionButton("MEDICA", TrilynkColors.Danger) {}
                ActionButton("RESCATE", TrilynkColors.Warning) {}
                ActionButton("ASISTENCIA", TrilynkColors.Primary) {}
                Metric("Contactos notificados", if (active) "4" else "0", TrilynkColors.Primary)
                Metric("Equipo mas cercano", "3.2 km DEMO", TrilynkColors.Primary)
            }
            Panel("COORDINACION", Modifier.weight(1f)) {
                ActionButton("ABRIR MAPA", TrilynkColors.Primary) {}
                ActionButton("INICIAR LLAMADA", TrilynkColors.Primary) {}
                ActionButton("ASIGNAR EQUIPO", TrilynkColors.Primary) {}
                ActionButton("ENVIAR ACTUALIZACION", TrilynkColors.Primary) {}
                ActionButton(if (active) "CANCELAR SOS" else "ACTIVAR SOS", TrilynkColors.Danger) {
                    if (active) onCancel() else onStart()
                }
            }
        }
    }
}

@Composable
private fun TacticalMapDemo(modifier: Modifier, showRoute: Boolean, alert: Boolean, onCompass: () -> Unit = {}) {
    Box(
        modifier = modifier
            .fillMaxHeight()
            .background(Color(0xFF182219))
            .border(1.dp, TrilynkColors.Outline),
    ) {
        Canvas(Modifier.fillMaxSize()) {
            val step = 48f
            var x = 0f
            while (x < size.width) {
                drawLine(Color(0x553A4852), Offset(x, 0f), Offset(x, size.height), 1f)
                x += step
            }
            var y = 0f
            while (y < size.height) {
                drawLine(Color(0x553A4852), Offset(0f, y), Offset(size.width, y), 1f)
                y += step
            }
            if (showRoute) {
                val route = Path().apply {
                    moveTo(size.width * .16f, size.height * .36f)
                    lineTo(size.width * .34f, size.height * .42f)
                    lineTo(size.width * .54f, size.height * .30f)
                    lineTo(size.width * .75f, size.height * .46f)
                }
                drawPath(route, TrilynkColors.Primary, style = Stroke(width = 5f))
            }
            drawCircle(TrilynkColors.Success, 18f, Offset(size.width * .43f, size.height * .48f))
            drawCircle(TrilynkColors.Warning, 18f, Offset(size.width * .72f, size.height * .28f))
            if (alert) {
                drawCircle(TrilynkColors.Warning.copy(alpha = .28f), 96f, Offset(size.width * .70f, size.height * .55f))
                drawCircle(TrilynkColors.Warning, 96f, Offset(size.width * .70f, size.height * .55f), style = Stroke(width = 3f))
            }
        }
        Text(
            "MAPA OFFLINE DEMO",
            color = Color.White,
            modifier = Modifier
                .align(Alignment.TopStart)
                .padding(12.dp)
                .background(Color(0xAA000000))
                .padding(horizontal = 10.dp, vertical = 6.dp),
            fontWeight = FontWeight.Bold,
        )
        Text(
            "34 37 45.2 S   58 22 31.8 O",
            color = Color.White,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(12.dp)
                .background(Color(0xAA000000))
                .padding(horizontal = 10.dp, vertical = 6.dp),
        )
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(14.dp)
                .size(72.dp)
                .background(Color(0xAA000000), RoundedCornerShape(36.dp))
                .border(1.dp, TrilynkColors.Primary, RoundedCornerShape(36.dp))
                .clickable { onCompass() },
            contentAlignment = Alignment.Center,
        ) {
            Text("N", color = TrilynkColors.Danger, fontWeight = FontWeight.Black)
        }
    }
}

@Composable
private fun Panel(title: String, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier = modifier
            .fillMaxHeight()
            .background(TrilynkColors.Surface, RoundedCornerShape(5.dp))
            .border(1.dp, TrilynkColors.Outline, RoundedCornerShape(5.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(title, color = TrilynkColors.Primary, fontWeight = FontWeight.Black)
        content()
    }
}

@Composable
private fun StepButton(number: Int, label: String, selected: Boolean, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        colors = ButtonDefaults.buttonColors(
            containerColor = if (selected) TrilynkColors.Primary else TrilynkColors.Surface,
            contentColor = if (selected) Color.Black else Color.White,
        ),
    ) {
        Text("$number  $label", fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun ActionButton(label: String, color: Color, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        colors = ButtonDefaults.buttonColors(containerColor = color, contentColor = if (color == TrilynkColors.Primary || color == TrilynkColors.Success) Color.Black else Color.White),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(label, fontWeight = FontWeight.Bold, maxLines = 1)
    }
}

@Composable
private fun NetworkStatusBar() {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        NetworkBox("HaLow", "CONECTADO", TrilynkColors.Success, Modifier.weight(1f))
        NetworkBox("LoRa", "DISPONIBLE", TrilynkColors.Warning, Modifier.weight(1f))
        NetworkBox("5G", "EN LINEA", TrilynkColors.Primary, Modifier.weight(1f))
    }
}

@Composable
private fun NetworkBox(name: String, status: String, color: Color, modifier: Modifier) {
    Row(
        modifier = modifier
            .height(48.dp)
            .background(TrilynkColors.Surface)
            .border(1.dp, color)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(name, color = Color.White)
        Text(status, color = color, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun StatusBadge(label: String, color: Color) {
    Text(
        label,
        color = color,
        modifier = Modifier
            .border(1.dp, color, RoundedCornerShape(4.dp))
            .padding(horizontal = 8.dp, vertical = 4.dp),
        fontWeight = FontWeight.Bold,
    )
}

@Composable
private fun LabeledField(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label.uppercase(), color = TrilynkColors.Muted)
        Text(value, color = Color.White, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun Metric(label: String, value: String, color: Color) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, Color(0x553A4852))
            .padding(10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, color = Color.White)
        Text(value, color = color, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun Conversation(title: String, preview: String, active: Boolean) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(if (active) TrilynkColors.ActivePanel else Color.Transparent)
            .border(1.dp, if (active) TrilynkColors.Primary else TrilynkColors.Outline)
            .padding(10.dp),
    ) {
        Text(title, color = Color.White, fontWeight = FontWeight.Bold)
        Text(preview, color = TrilynkColors.Muted, maxLines = 1)
    }
}

@Composable
private fun ChatBubble(sender: String, text: String, color: Color) {
    Column(
        modifier = Modifier
            .fillMaxWidth(.78f)
            .background(color.copy(alpha = .16f), RoundedCornerShape(6.dp))
            .border(1.dp, color, RoundedCornerShape(6.dp))
            .padding(12.dp),
    ) {
        Text(sender, color = color, fontWeight = FontWeight.Bold)
        Text(text, color = Color.White)
    }
}

@Composable
private fun ColumnScope.BigCircle(label: String) {
    Box(
        modifier = Modifier
            .size(142.dp)
            .align(Alignment.CenterHorizontally)
            .border(5.dp, TrilynkColors.Primary, RoundedCornerShape(72.dp)),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = Color.White, fontWeight = FontWeight.Black)
    }
}

@Composable
private fun ColumnScope.VideoPlaceholder() {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .weight(1f)
            .background(Color(0xFF263223))
            .border(1.dp, TrilynkColors.Outline),
        contentAlignment = Alignment.Center,
    ) {
        Text("FUENTE VIDEO SIMULADA 1080p", color = Color.White, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun LinkCard(title: String, status: String, color: Color, modifier: Modifier) {
    Panel(title, modifier.height(160.dp)) {
        Text(status, color = color, fontWeight = FontWeight.Black)
        Metric("Senal", "DEMO", color)
        Metric("Ruta", "SIMULADA", color)
    }
}

@Composable
private fun RoutingRow(kind: String, ip: String, lora: String, backhaul: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(kind, color = Color.White, modifier = Modifier.weight(.7f))
        Text(ip, color = TrilynkColors.Success, modifier = Modifier.weight(1f))
        Text(lora, color = TrilynkColors.Warning, modifier = Modifier.weight(1f))
        Text(backhaul, color = TrilynkColors.Backhaul, modifier = Modifier.weight(1f))
    }
}

@Composable
private fun ModuleCard(title: String, status: String, description: String, color: Color) {
    Panel(title, Modifier.height(150.dp).fillMaxWidth()) {
        Text(status, color = color, fontWeight = FontWeight.Bold)
        Text(description, color = Color.White)
    }
}

private fun titleFor(section: Section): String = when (section) {
    Section.Setup -> "CONFIGURACION DE MISION"
    Section.Plan -> "PLANIFICACION DE CAMPO"
    Section.Map -> "OPERACION CONDOR 01"
    Section.Messages -> "COMUNICACIONES"
    Section.Video -> "VIDEO EN VIVO"
    Section.Links -> "GESTOR DE ENLACES"
    Section.Drones -> "CONTROL DE DRONES"
    Section.Modules -> "MODULOS TRILYNK"
    Section.Sos -> "GESTION DE EMERGENCIA"
}

private fun iconFor(section: Section): String = when (section) {
    Section.Setup -> "*"
    Section.Plan -> "P"
    Section.Map -> "M"
    Section.Messages -> "C"
    Section.Video -> "V"
    Section.Links -> "L"
    Section.Drones -> "D"
    Section.Modules -> "#"
    Section.Sos -> "!"
}
