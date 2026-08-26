# Modelo de amenazas inicial

## Activos

- Posiciones y marcadores operativos.
- Mensajes CoT.
- Bandeja de salida.
- Identidad de dispositivo futura.
- Configuracion de servidores y certificados futuros.

## Amenazas

- Dispositivo perdido: datos locales expuestos si no hay bloqueo del sistema.
- APK adulterado: binario modificado fuera del canal privado.
- Actualizacion maliciosa: servidor o paquete de update comprometido.
- Servidor comprometido: datos y rutas de sincronizacion manipulados.
- Certificado robado: suplantacion de dispositivo o servidor.
- Nodo de red falso: transporte anuncia capacidades falsas.
- Captura de trafico: exposicion o analisis de metadata.
- Repeticion de eventos: reenvio de CoT vencidos o duplicados.
- Dependencia comprometida: artefactos de build o librerias alteradas.
- Fuga por logs: informacion sensible en Logcat o reportes.
- Acceso fisico: extraccion del almacenamiento interno.
- Plugin malicioso: extension no autorizada ejecuta codigo no revisado.
- Comando de dron no autorizado: riesgo futuro, excluido del MVP.

## Controles aplicados desde el MVP

- Sin secretos hardcodeados.
- Sin trafico HTTP claro configurado.
- XML CoT parseado con XXE deshabilitado.
- Limites de tamano para CoT entrante.
- Identificadores unicos.
- Caducidad de eventos.
- Logs evitados en rutas sensibles.
- `keystore.properties.example`, sin claves reales.
- `.gitignore` excluye keystores, builds, datos edge y `keystore.properties`.
- Verificacion SHA-256 para artefactos privados.
- TRILYNK Air inicia solo en simulacion con geocerca y rechazo de comandos prohibidos.

## Pendientes

- Cifrado local de base de datos.
- mTLS y pinning de certificados.
- SBOM automatizado.
- Firma de produccion y verificacion de hash.
- Auditoria formal de dependencias.
