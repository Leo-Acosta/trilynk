# Evidencia integrada - GATE 2 ResponsiveShell

Fecha: 2026-08-15

## Baseline

- Rama: `codex/gate-02-field-responsive`.
- Base estable: `fcfcf15` (`docs: establish integrated gate 0-1 baseline`).
- Build verificado: `gate-02-responsive-shell-4`.
- Servidor local: `http://127.0.0.1:8787/command`.

## Cambios observables

1. El telefono horizontal usa una composicion tactica, no un dashboard de
   escritorio reducido.
2. El mapa ocupa 75.6 % del alto total de la consola a 916 x 412.
3. Los controles principales del mapa cumplen 44 x 44 CSS px como minimo.
4. No existe overflow horizontal en los perfiles de telefono comprobados.
5. El panel contextual, la navegacion y el editor de PLAN no pueden permanecer
   abiertos simultaneamente.
6. El editor de PLAN sale del flujo del mapa y se abre como bandeja tactil.
7. `VisualViewport` actualiza altura util, desplazamiento y estado de teclado.
8. El selector CAMPO/COMANDO sigue disponible dentro del menu en vertical.

## Pruebas

```text
node --check public/command/responsive-shell.js  -> passed
node --check public/command/app.js               -> passed
node --test test/field-shell.test.js             -> 9/9 passed
npm test                                         -> 149/149 passed
npm run security:scan                            -> passed
```

No se alteraron GPS, PMTiles, mensajeria, drones ni contratos backend. El
navegador no registro errores de consola durante la matriz responsiva.

## Matriz visual automatizada

| Perfil | Viewport observado | Resultado |
|---|---:|---|
| Telefono horizontal | 916 x 412 | CAMPO, mapa 899 x 311, 75.6 %, 0 overflow |
| Telefono vertical | 480 x 916 | CAMPO, mapa primero, 0 overflow |
| Tableta | 1024 x 768 | Perfil tablet detectado, COMANDO conservado |
| Escritorio | 1280 x 800 o mayor | COMANDO, estilos previos conservados |

## Validacion humana pendiente

Se transfiere a GATE 15: dispositivo fisico, guantes, barra Brave, teclado
virtual, PWA instalada, rotacion repetida y prueba prolongada. Esta evidencia
no equivale a validacion fisica.
