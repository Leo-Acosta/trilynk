# GATE 17.4 - PMTiles nativo y multimedia fisica

## Alcance cerrado

- El cliente Android incluye el PMTiles de Buenos Aires dentro del APK y lo sirve exclusivamente por loopback (`<REDACTED_PRIVATE_IP>.1`) a MapLibre.
- La app no necesita Internet ni el Edge para dibujar calles, edificios, agua y limites incluidos en el archivo.
- Si el mapa nativo falla, la pantalla conserva un fallback rotulado y no lo presenta como cartografia real.
- Camara, video y microfono usan contratos Android y permisos separados; solicitar GPS no abre permisos multimedia.
- Las capturas se guardan en almacenamiento privado de la app y se identifican con MIME, bytes, fecha y SHA-256.
- Detener o destruir la Activity libera la grabadora; una nota incompleta se cancela sin publicarse.

## Limites honestos

- No hay streaming de video ni llamada de audio hacia un central dentro de este GATE.
- Una captura local no equivale a entrega remota confirmada.
- El mapa empaquetado cubre Buenos Aires y tiene zoom maximo 15.
- No se declara validacion fisica hasta ejecutar el guion con un celular o tablet autorizado.

## Validacion en dispositivo

```powershell
.\scripts\android-device-validation.ps1 -InstallDebugApk
```

El guion falla de forma visible si ADB no encuentra un dispositivo autorizado. Luego se realiza la matriz manual documentada en `docs/FIELD_VALIDATION_MATRIX.md`, incluyendo modo avion, GPS, brujula, rotacion, suspension, foto, video y nota de voz.

## Arquitectura

- `PmtilesArchive`: lector acotado PMTiles v3, con limites de lectura y validacion de coordenadas.
- `OfflinePmtilesServer`: servidor HTTP local enlazado solo a loopback.
- `NativeOfflineMapSurface`: ciclo Compose/MapLibre, fuente PMTiles y capa GPS.
- `PhysicalMediaCoordinator`: URI segura mediante `FileProvider` para foto y video.
- `PhysicalAudioRecorder`: `MediaRecorder` sobre almacenamiento privado con cierre determinista.

La siguiente etapa debe conectar estos artefactos locales con el flujo de adjuntos y evidencias, manteniendo confirmacion, fragmentacion, cola durable e integridad extremo a extremo.
