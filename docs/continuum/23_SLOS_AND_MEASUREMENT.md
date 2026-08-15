# SLOs y medicion

No hay SLO de campo validado. Se mediran antes de fijar objetivo:

| Metrica | Metodo | Baseline |
|---|---|---|
| Tiempo de mapa util | cold start a primer frame | pendiente por dispositivo |
| Edad GPS | now - observedAt | disponible, falta campo |
| Error de heading | referencia externa | pendiente |
| Entrega local | enqueue a receipt | tests, falta LAN real |
| Recuperacion de cola | retorno IP a drain | tests, falta campo |
| Consumo | bateria/energia por hora | pendiente |
| Error runtime | logs por hora | pendiente |

Objetivos provisionales se aprobaran solo despues de al menos un baseline
repetible por perfil de dispositivo.

