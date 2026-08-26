# Preguntas abiertas

1. Que modelos de telefono/tableta seran hardware objetivo? Recomendacion:
   elegir dos con magnetometro y GNSS documentados; afecta GATE 2, 4, 5 y 15.
2. Cual sera la CA interna y politica de enrolamiento? Mantener desarrollo
   local hasta decidir; afecta HTTPS/mTLS y despliegue.
3. Existe un central TAK autorizado para interoperabilidad? Mantener
   `LOCAL_ONLY`; afecta validacion, no el funcionamiento local.
4. Que retencion legal/operativa tendran ubicacion, mensajes y auditoria?
   Aplicar minima provisional; afecta privacidad y exportaciones.
5. Se requiere llamada entrante con pantalla apagada? Si es MUST, priorizar
   Android foreground service; PWA no promete paridad.

Ninguna pregunta bloquea GATE 2-5. Todas bloquean declaraciones de produccion.

