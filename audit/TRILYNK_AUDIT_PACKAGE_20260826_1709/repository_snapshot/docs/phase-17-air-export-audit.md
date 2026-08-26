# Phase 17 - Air persistence and operation export

Date: 2026-08-12.

Gate 14 makes simulated Air state traceable across restarts and adds a signed local operation export package.

## Built

- Persistent Air simulator state.
- Persistent Air telemetry and command audit.
- Command audit now records:
  - command type;
  - accept/reject result;
  - reason;
  - operator;
  - correlation id;
  - before/after telemetry snapshots.
- Production server wires Air state to `data/operations/air-state.json`.
- Operation export package generator.
- Verifiable operation export manifest with SHA-256 and local HMAC-SHA256 signature.
- Protected export endpoint requiring `report:export`.
- Export includes:
  - mission config;
  - mission plan;
  - chat;
  - mission records;
  - media sessions;
  - Air telemetry/audit;
  - events;
  - outbox;
  - security control and audit integrity state.

## Endpoint

- `POST /v1/reports/operation-export`

## Data files

- `data/operations/air-state.json`
- `data/exports/trilynk-operation-<timestamp>.json`
- `data/exports/trilynk-operation-<timestamp>.json.manifest.json`

## Validation

```text
npm test              -> 78 passed
npm run security:scan -> passed
```

## Security note

The export signature is a local development HMAC intended for tamper detection during local operation testing. Production field deployment should replace it with a managed private signing key, hardware-backed key, or detached signature workflow.

## Remaining

- UI button for operation export.
- Encrypted-at-rest export packages.
- Export verification CLI.
- Retention and rotation policy for Air and operation logs.
