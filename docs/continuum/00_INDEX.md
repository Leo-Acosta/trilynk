# TRILYNK CONTINUUM - Indice documental

Version: 0.1.0
Estado: expediente inicial, GO CON CONDICIONES

## Convenciones

- `VERIFIED_IN_REPO`: comprobado en codigo, test o ejecucion.
- `DOCUMENTED_EXISTING`: documentado internamente, no reproducido en este ciclo.
- `ENGINEERING_INFERENCE`: inferencia tecnica explicitada.
- `PROPOSAL`: decision futura.
- `OPEN_QUESTION`: requiere evidencia o gate humano.

Los estados operacionales canonicos estan en
`docs/MASTER_PROMPT_INTEGRATED.md`.

## Mapa de documentos

| Expediente requerido | Fuente canonica |
|---|---|
| Vision y escenarios | `01_EXECUTIVE_VISION.md`, `03_USERS_AND_OPERATIONAL_SCENARIOS.md` |
| Estado y brecha | `02_CURRENT_STATE_AND_GAP.md` |
| Requisitos | `04_REQUIREMENTS.md` |
| Arquitectura/C4 | `docs/architecture.md`, `05_SYSTEM_CONTEXT_AND_C4.md` |
| Dominio y estados | `06_DOMAIN_MODEL.md`, `07_STATE_MACHINES.md` |
| Contratos y observabilidad | `08_DATA_CONTRACTS.md`, `09_OBSERVABILITY_AND_DATA_QUALITY.md` |
| Readiness y continuidad | `10_READINESS_ENGINE.md`, `12_CONTINUITY_CAPSULE.md` |
| Enlaces y degradacion | `11_CONNECTIVITY_FORECASTER.md`, `13_CAPABILITY_ROUTER.md`, `14_SEMANTIC_DEGRADATION.md` |
| PNT y SOS | `15_PNT_CONFIDENCE.md`, `16_RESILIENT_SOS.md` |
| Simulacion y recuperacion | `18_MISSION_REHEARSAL_DIGITAL_TWIN.md`, `19_RECOVERY_LEDGER_AND_PROVENANCE.md` |
| UX, seguridad y pruebas | `20_UX_AND_HUMAN_FACTORS.md`, `docs/threat-model.md`, `22_TEST_AND_EVALUATION_PLAN.md` |
| Roadmap, riesgo y trazabilidad | `24_IMPLEMENTATION_ROADMAP_GATE_17.md`, `25_RISK_REGISTER.md`, `26_TRACEABILITY_MATRIX.md` |
| Movilidad y comunicaciones | `30_MOBILE_FIELD_MODE.md` a `39_MOBILE_FIELD_TEST_PLAN.md` |
| Auditoria documental | `DOCUMENTATION_AUDIT.md` |

## Gates documentales

| Gate | Estado | Criterio |
|---|---|---|
| GATE 0 | APROBADO | Baseline reproducible y rollback disponible |
| GATE 1 | GO CON CONDICIONES | Contratos suficientes para GATE 2-6; CONTINUUM aun NO-GO |
| GATE 17.0 | IMPLEMENTADO / BLOQUEADO | Evaluador disponible; requiere cerrar validacion fisica GATE 4-5 |
