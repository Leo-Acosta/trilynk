# Phase 14 - Mission configuration backend

Date: 2026-08-12.

Gate 11 turns mission setup from a visual console into a persistent local backend contract.

## Built

- Persistent mission configuration at `data/mission/config.json`.
- Mission lifecycle: `DRAFT`, `VALIDATED`, `ACTIVE`, `CLOSED`.
- Mission identity, time window, area, teams, networks and security policy model.
- Backend validation checks for identity, time window, area, teams, networks and local security.
- Role permissions:
  - Operators can view mission state.
  - Supervisors and admins can configure, validate and activate missions.
- CSRF-protected mutation endpoints.
- Local firewall allowlist for mission mutation routes.
- Security audit events for update, validate, activate and close attempts.
- Mission report now includes the current mission configuration.
- Command UI reads mission configuration from backend and uses backend actions for save, validate and activate.

## Endpoints

- `GET /v1/mission/config`
- `PATCH /v1/mission/config`
- `POST /v1/mission/config/validate`
- `POST /v1/mission/config/activate`
- `POST /v1/mission/config/close`

## Validation

```text
npm test              -> 67 passed
npm run security:scan -> passed
```

## Remaining

- Editable mission configuration form instead of read-only fields.
- Persistent mission plan backend: routes, waypoints, coverage zones and CoT publication.
- Persistent chat/media stores; current mission config is persistent, but chat/media stores remain memory-backed.
- Versioned mission revisions and export/import packages.
