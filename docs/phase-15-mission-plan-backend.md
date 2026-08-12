# Phase 15 - Mission plan backend

Date: 2026-08-12.

Gate 12 adds a persistent planning backend for field routes, waypoints, coverage zones, validation and controlled CoT publication.

## Built

- Persistent mission plan at `data/mission/plan.json`.
- Plan lifecycle: `DRAFT`, `VALIDATED`, `PUBLISHED`.
- Route model with metrics, waypoints and coverage zones.
- Backend validation for identity, waypoints, coverage and metrics.
- CoT route publication from validated plans.
- Published CoT is stored through the existing event/outbox pipeline.
- Role control:
  - Operators can view plans.
  - Supervisors and admins can edit/validate/publish.
- CSRF-protected mutation endpoints.
- Local firewall allowlist for plan mutation routes.
- Mission report now includes `missionPlan`.
- Command UI reads plan state and calls backend actions for save, validate and publish CoT.

## Endpoints

- `GET /v1/mission/plan`
- `PATCH /v1/mission/plan`
- `POST /v1/mission/plan/validate`
- `POST /v1/mission/plan/publish-cot`

## Validation

```text
npm test              -> 72 passed
npm run security:scan -> passed
```

## Remaining

- Interactive route editing from the map UI.
- Multiple named plans per mission.
- CoT publication transport status beyond local event/outbox persistence.
- Import/export of mission plan packages.
- Offline map package validation.
