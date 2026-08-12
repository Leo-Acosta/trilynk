# TRILYNK — Especificación funcional inicial

Versión: 0.1 — prototipo Android privado

## 1. Principios

- Producto propio, compatible con CoT/TAK mediante adaptadores, sin usar ATAK como núcleo.
- Operación offline-first: una misión local debe seguir funcionando sin Internet.
- Transportes desacoplados de la interfaz mediante interfaces/adaptadores.
- Cifrado en tránsito y en reposo; certificados y claves fuera del repositorio.
- Funciones peligrosas o irreversibles requieren confirmación explícita.
- La geolocalización debe distinguir posición real, última posición y posición simulada de desarrollo.
- LoRa no transporta audio, video, archivos grandes ni control de drones.

## 2. Plataforma inicial recomendada

- Android nativo, Kotlin y Jetpack Compose.
- `minSdk` 29; objetivo ajustado a la versión estable disponible al iniciar el proyecto.
- Arquitectura modular Clean Architecture + MVVM/MVI.
- Room para persistencia; DataStore para preferencias.
- WorkManager para sincronización diferida.
- Coroutines/Flow para estado reactivo.
- MapLibre Native para mapas; formatos offline MBTiles y GeoPackage mediante adaptadores.
- Ubicación con APIs Android, sin dependencia obligatoria de Google Play Services.
- WebRTC para audio/video bidireccional IP.
- TLS 1.3/mTLS para servicios; WireGuard pertenece a la capa de red, no a la lógica de UI.
- CoT XML/JSON mediante un módulo de interoperabilidad separado.

## 3. Navegación y rutas

| Orden | Botón | Ruta sugerida | Estado activo |
|---:|---|---|---|
| 1 | Configuración | `/mission/setup` | Cian |
| 2 | Plan | `/mission/plan` | Cian + marca de prioridad |
| 3 | Mapa | `/map` | Cian |
| 4 | Mensajes | `/communications` | Cian |
| 5 | Video | `/video` | Cian |
| 6 | Enlaces | `/links` | Cian |
| 7 | Drones | `/drones` | Cian |
| 8 | Módulos | `/modules` | Cian |
| 9 | SOS | `/sos` | Rojo |

SOS usa un modo de navegación reducido mientras el evento está activo.

## 4. Máquina de estados de la misión

`DRAFT → VALIDATING → READY → ACTIVE → PAUSED → COMPLETED → ARCHIVED`

No se permite `ACTIVE` hasta completar:

- identidad y responsable;
- fecha/ventana de operación;
- al menos un equipo u operador;
- área geográfica válida;
- mapa base disponible o advertencia aceptada;
- política de redes;
- certificados/seguridad;
- revisión final.

## 5. Configuración de misión

### 5.1 Etapas

1. Datos
2. Equipos
3. Mapa y zona
4. Redes
5. Seguridad
6. Revisión

### 5.2 Datos mínimos

- `missionId`: UUID local.
- `name`: requerido, 3–80 caracteres.
- `code`: requerido, único, `[A-Z0-9-]{3,24}`.
- `operationType`: catálogo configurable.
- `coordinatorUserId`: requerido.
- `description`: hasta 1000 caracteres.
- `startAt` y `endAt`: fin posterior al inicio.
- `status`.
- `createdAt`, `updatedAt`, `version`.

### 5.3 Geolocalización y cartografía

La pantalla **Mapa y zona** debe permitir:

- usar GPS/GNSS del dispositivo con permiso en tiempo de ejecución;
- introducir latitud/longitud manualmente;
- seleccionar un punto en el mapa;
- mostrar precisión, fecha y origen de la posición;
- definir radio operativo;
- dibujar, editar y eliminar polígonos;
- definir punto central, punto de reunión y límites;
- importar GeoJSON, KML y GPX;
- admitir MBTiles y GeoPackage como cartografía offline por adaptadores;
- descargar/preparar un área offline cuando haya un proveedor configurado;
- seleccionar sistema de coordenadas; MVP: WGS84/EPSG:4326;
- validar latitud `[-90,90]`, longitud `[-180,180]`, geometría no autointersectada y área no vacía;
- guardar `geometry`, `bbox`, `centroid`, `radiusMeters`, `source`, `accuracyMeters` y `capturedAt`.

Estados de permiso: `unknown`, `granted`, `denied`, `permanentlyDenied`. La aplicación debe explicar cómo habilitar el permiso, sin bloquear la entrada manual.

Privacidad: no enviar ubicación a un servidor hasta que la misión esté activa y la política lo autorice.

## 6. Plan

- Crear marcadores, rutas, áreas, puntos de reunión y capas.
- Medir distancia y superficie.
- Importar/exportar GeoJSON, KML y GPX.
- Guardar versión local del plan.
- Compartir solo con confirmación.
- Publicar eventos CoT mediante el adaptador de interoperabilidad.
- Funcionar sobre mapas offline.

## 7. Mapa operativo

- Posiciones propias, equipos, relays, drones y alertas.
- Capas activables y leyenda.
- Distinción visual entre posición reciente, retrasada y sin conexión.
- Seguimiento opcional; nunca ocultar el origen/antigüedad de un dato.
- Resumen de operadores, alertas, drones y relays.
- Estado de HaLow, LoRa y backhaul visible.

## 8. Mensajes, voz y llamadas

- Canales de misión y conversaciones directas.
- Mensajes con estado pendiente/enviado/entregado/fallido.
- Cola offline y reintento idempotente.
- PTT y llamada bidireccional solo sobre IP.
- Adjuntos con límites configurables.
- Fallback LoRa: texto breve, posición compacta y SOS.
- Cifrado y autenticación de interlocutores.

## 9. Video

- Fuentes: operador, cámara fija, dron u otra fuente autorizada.
- Vista única/cuadrícula; selección de calidad adaptativa.
- Audio bidireccional IP, grabación local y captura.
- Mostrar bitrate, latencia, transporte y cifrado.
- WebRTC como primera implementación; señalización desacoplada.
- No iniciar cámara/micrófono sin consentimiento y permisos.
- LoRa siempre muestra `SIN AUDIO NI VIDEO`.

## 10. Enlaces

Modelo común `TransportAdapter`:

- `IpFieldTransport` — HaLow/Wi‑Fi/LAN.
- `LoRaTransport` — adaptador abstracto para Meshtastic.
- `BackhaulTransport` — 4G/5G/satélite/Internet.

Política automática por tipo de tráfico:

| Tráfico | HaLow/IP | LoRa | Backhaul |
|---|---|---|---|
| SOS | principal | respaldo | réplica/core |
| Posición | tiempo real | versión compacta | réplica/core |
| Mensajes | tiempo real | breves | réplica/core |
| Audio | sí | no | sí |
| Video | sí | no | sí |
| Control de drones | sí, si el fabricante lo admite | no | solo si está autorizado |

No simular dBm, latencia o calidad como datos reales: el modo demo debe estar rotulado.

## 11. Drones

- Implementación inicial mediante `DroneAdapter` simulado.
- Telemetría: posición, altura, velocidad, batería, enlace y retorno.
- Video como fuente del módulo Video.
- Geofence y plan de vuelo civil.
- RTH, pausa y aterrizaje requieren confirmación.
- Integrar SDKs de fabricantes solo como módulos opcionales y respetando licencias.
- No incluir funciones ofensivas, selección de blancos ni cargas útiles dañinas.

## 12. Módulos

- Registro local de módulos y capacidades.
- Paquetes privados firmados; lista de confianza administrada.
- Verificación de firma, versión mínima y permisos declarados.
- Ningún módulo puede leer ubicación, cámara, micrófono o claves sin capacidad autorizada.
- MVP: módulos internos estáticos; carga dinámica queda fuera hasta auditar el modelo de seguridad.

## 13. SOS

- Activación mediante pulsación prolongada y confirmación háptica.
- Evento con UUID, usuario, misión, posición, precisión, hora y tipo de ayuda.
- Envío simultáneo por transportes disponibles; reintento y acuse.
- Actualizaciones periódicas configurables.
- Cancelación con PIN/biometría y motivo; conservar auditoría.
- Navegación reducida durante el evento.
- El prototipo no reemplaza servicios públicos de emergencia.

## 14. Interoperabilidad CoT/TAK

- Adaptador de importación/exportación independiente del dominio.
- Validar esquema, tamaño, identidad, tiempo y TTL.
- Mapear eventos externos a modelos internos; no almacenar XML como modelo principal.
- Certificados cliente por entorno, revocación y rotación.
- Preparar pruebas con un servidor de laboratorio autorizado; no incluir secretos.

## 15. Seguridad

- Android Keystore para claves de dispositivo.
- SQLCipher o cifrado equivalente para datos sensibles.
- mTLS para servicios propios; pinning administrable y rotación planificada.
- RBAC inicial: Administrador, Coordinador, Operador, Observador.
- Auditoría inmutable lógica: altas, cambios, exportaciones, SOS y comandos críticos.
- Bloqueo por inactividad, limpieza remota solo con diseño y autorización posteriores.
- Builds firmadas fuera del repositorio y distribución privada mediante MDM o APK firmado.
- No incluir credenciales, certificados o endpoints reales en Git.

## 16. Datos principales

- `Mission`, `MissionMember`, `Team`, `Role`.
- `GeoPoint`, `GeoArea`, `MapPackage`, `MapLayer`, `Track`.
- `Plan`, `PlanFeature`, `CotEvent`.
- `Conversation`, `Message`, `Attachment`, `CallSession`.
- `VideoSource`, `VideoSession`, `Recording`.
- `TransportStatus`, `RoutingPolicy`, `RelayNode`.
- `Drone`, `DroneTelemetry`, `DroneCommand`.
- `SosEvent`, `SosDelivery`, `AuditEvent`.
- `ModuleDescriptor`, `ModulePermission`.

## 17. Estados transversales de UI

Cada pantalla debe implementar: carga, datos, vacío, offline, permiso denegado, error recuperable y error no recuperable. Toda operación de escritura debe mostrar progreso y resultado. Los renders representan el estado `datos/demo`.

## 18. Alcance MVP

Incluido:

- shell de navegación y tema;
- configuración completa y mapa/zona;
- mapas offline y geometrías;
- plan básico;
- mapa operativo con datos simulados;
- mensajería local/simulada;
- estado de enlaces simulado;
- video WebRTC de laboratorio o fuente simulada;
- adaptadores simulados de LoRa, CoT y drones;
- SOS de laboratorio claramente rotulado;
- persistencia, seguridad básica y pruebas.

Fuera del MVP:

- firmware propio de radios;
- control universal de drones;
- despliegue productivo de servidor central;
- llamadas reales a servicios públicos;
- instalación dinámica de código de terceros;
- confianza automática en datos CoT externos.

## 19. Criterios mínimos de aceptación

- Compila con un comando documentado y sin secretos.
- Navegación exacta según renders.
- Misión persiste tras reiniciar.
- Configuración geográfica funciona sin Google Play Services obligatorio.
- Importación GeoJSON/KML/GPX validada; fallos no destruyen datos anteriores.
- Mapas offline visibles sin Internet.
- LoRa nunca se selecciona para audio/video/control.
- SOS demo genera auditoría y acuses simulados.
- Pruebas unitarias para validadores, máquina de estados y política de transporte.
- Pruebas UI para crear misión, guardar zona, activar misión y abrir Plan.
- README con instalación privada del APK de desarrollo y limitaciones.
