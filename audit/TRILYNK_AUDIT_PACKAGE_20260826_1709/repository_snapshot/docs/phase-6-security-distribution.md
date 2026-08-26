# Fase 6: Seguridad y distribucion privada

Estado: implementado parcialmente y verificado en Node.js.

## Alcance realizado

- `.gitignore` para excluir keystores, claves reales, builds y datos edge.
- `distribution/` reservado para manifiestos, hashes y firmas separadas.
- `keystore.properties.example` sin secretos reales.
- Build Android preparado para usar firma privada solo si existe `keystore.properties`.
- Android bloquea trafico claro por defecto mediante `network_security_config.xml`.
- Manifiestos de artefactos con SHA-256:
  - `dev`
  - `pilot`
  - `release`
- Verificacion de artefactos contra hash esperado.
- Canal `release` requiere firma separada.
- Escaner local basico de secretos.

## Lo que no se hizo

- No se genero keystore real.
- No se firmo APK de produccion.
- No se publico artefacto.
- No se configuro portal privado.
- No se implemento mTLS todavia.

## Comandos

```powershell
cd trilynk\edge
npm test
npm run security:scan
```

## Pendiente para cerrar produccion

- Instalar toolchain Android.
- Generar APK debug y release.
- Guardar keystore fuera del repositorio.
- Firma separada de manifiestos release.
- mTLS para TRILYNK Core.
- SBOM automatizado.
