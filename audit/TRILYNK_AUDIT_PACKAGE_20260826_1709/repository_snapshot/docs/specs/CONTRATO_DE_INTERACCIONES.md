# Contrato de interacciones de la interfaz

Este documento evita implementar botones decorativos. Cada acción debe disparar un evento, producir estado observable y ofrecer feedback.

## Configuración

| Control | Evento | Resultado |
|---|---|---|
| Guardar borrador | `SaveMissionDraft` | persiste localmente y confirma fecha de guardado |
| Validar misión | `ValidateMission` | muestra errores por etapa o pasa a `READY` |
| Activar misión | `ActivateMission` | confirmación, auditoría y estado `ACTIVE` |
| Configurar mapa y geolocalización | `OpenMissionGeoSetup` | abre etapa 3 preservando el formulario |
| Usar ubicación actual | `AcquireCurrentLocation` | solicita permiso, obtiene precisión y permite confirmar |
| Coordenadas manuales | `SelectManualLocation` | habilita latitud/longitud y valida rango |
| Seleccionar en mapa | `SelectPointOnMap` | activa modo de selección y permite cancelar |
| Dibujar área | `StartPolygonEdit` | crea geometría editable; guardar requiere validación |
| Importar archivo | `ImportGeoFile` | selector de archivo, validación y vista previa antes de reemplazar |
| Descargar área offline | `PrepareOfflineArea` | estima tamaño, solicita confirmación y muestra progreso |
| Guardar zona | `SaveMissionGeoArea` | persiste geometría/versionado y vuelve a la etapa |

## Plan

| Control | Evento | Resultado |
|---|---|---|
| Marcador/Ruta/Área | `SelectPlanTool` | cambia herramienta activa, ESC/cancelar revierte |
| Medir | `StartMeasurement` | muestra distancia/superficie sin guardar automáticamente |
| Importar | `ImportPlanFeatures` | vista previa y resolución de duplicados |
| Guardar plan | `SavePlan` | nueva versión local y auditoría |
| Compartir | `SharePlan` | elige destinatarios y transporte |
| Publicar CoT | `PublishPlanAsCot` | solo con adaptador configurado; muestra acuse/error |

## Mensajes

| Control | Evento | Resultado |
|---|---|---|
| Enviar mensaje | `SendMessage` | crea elemento pendiente, encola y actualiza estado |
| Mantener para hablar | `StartPtt` / `StopPtt` | permiso de micrófono, indicador de transmisión y error de red |
| Llamada | `StartAudioCall` | negociación IP; LoRa no aparece como ruta válida |
| Video | `StartVideoCall` | abre módulo Video con fuente/conversación |

## Video

| Control | Evento | Resultado |
|---|---|---|
| Seleccionar fuente | `SelectVideoSource` | cambia reproductor y métricas |
| Vista única/cuadrícula | `SetVideoLayout` | conserva fuentes seleccionadas |
| Captura | `CaptureFrame` | permiso, archivo local y confirmación |
| Grabar | `ToggleRecording` | estado rojo, tiempo y almacenamiento disponible |
| Audio/Hablar | `TogglePlaybackAudio` / `ToggleTalkback` | permisos y estado explícito |
| Compartir flujo | `ShareVideoSession` | destinatarios autorizados y enlace de sesión |

## Enlaces

| Control | Evento | Resultado |
|---|---|---|
| Automático | `SetRoutingMode` | alterna automático/manual y valida reglas |
| Política por tráfico | `EditRoutingPolicy` | impide seleccionar LoRa para audio/video/control |
| Estado de transporte | `OpenTransportDetails` | métricas reales o etiqueta DEMO |

## Drones

| Control | Evento | Resultado |
|---|---|---|
| Captura/Grabar | `DroneCameraAction` | delega al adaptador de video |
| Gimbal | `SetGimbal` | solo si el adaptador declara capacidad |
| RTH | `RequestReturnHome` | diálogo de confirmación + acuse del dispositivo |
| Pausar misión | `RequestMissionPause` | confirmación y cambio de estado |
| Aterrizar | `RequestLanding` | confirmación reforzada y auditoría |

## Módulos

| Control | Evento | Resultado |
|---|---|---|
| Configurar/Abrir | `OpenModule` | verifica capacidad/permiso y navega |
| Importar paquete firmado | `ImportSignedModulePackage` | valida firma y manifiesto; MVP no ejecuta código dinámico |

## SOS

| Control | Evento | Resultado |
|---|---|---|
| Activar SOS | `StartSosHold` / `ConfirmSos` | pulsación prolongada, vibración, evento y entregas |
| Tipo de ayuda | `SetSosAssistanceType` | actualiza el evento y notifica |
| Abrir mapa | `OpenSosMap` | centra en posición confirmada y precisión |
| Iniciar llamada | `StartSosCall` | solo IP; fallo no cancela el SOS |
| Asignar equipo | `AssignSosTeam` | selección y acuse |
| Enviar actualización | `SendSosUpdate` | posición/estado nuevo, versionado y auditoría |
| Cancelar SOS | `RequestSosCancellation` | PIN/biometría, motivo y confirmación final |

## Reglas comunes

- Evitar doble envío con identificadores idempotentes.
- Deshabilitar temporalmente el botón durante una escritura en curso.
- Un timeout no equivale a fallo definitivo: mostrar `estado desconocido` y permitir consultar/reintentar.
- Toda acción crítica produce `AuditEvent`.
- Navegar atrás no descarta cambios sin advertencia.
