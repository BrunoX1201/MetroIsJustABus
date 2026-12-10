# ADR-0010: Single-writer migrations during blue-green deployment

- **Status:** Accepted on merge of this PR
- **Date:** 2026-12-09
- **Deciders:** Gonçalo Silva (proposal); repository reviewers (acceptance)
- **Related:** D-05, FR-23, NFR-4; `ticket-purchase` DD-04 and R-09; production deployment plan P-2/P-3; steering principle 21

## Context

The production deployment starts a second application color while the previous color still uses the same PostgreSQL databases. The current deployment script backs up the three databases before starting the new color, but it does not yet execute application migrations. Running migrations on every service start would allow both colors, restarts and concurrent instances to modify the schema. Rolling back the proxy or image cannot undo a database change. The project already requires migrations to preserve the previous version while both colors coexist; this ADR defines who runs them and how failure and rollback behave.

## Decision

The deployment workflow runs migrations **once per database as a dedicated step**, after verified backups and before starting the target color. Application processes do not run production migrations on startup. The migrator for each database takes a database-level lock, records applied migration IDs and exits without changes on repetition; a concurrent migrator waits or fails without applying the same migration twice.

- Each production migration must be compatible with the currently active application version. Additive changes are applied first; old columns and behavior remain until a later release after the old image is no longer a rollback candidate. Editing a migration already applied in a shared environment is forbidden.
- The deployment stops before proxy switching if a backup or migration fails. The active color keeps serving. The target color starts only after all required migrations succeed.
- A deployment with a smoke failure retains the compatible schema and returns traffic to the previous color. The manual rollback workflow switches images and proxy only; it never runs down migrations automatically.
- If a schema change cannot preserve compatibility, it requires a separately reviewed maintenance procedure with writes stopped, a verified restore plan and an explicit release decision. It does not enter the normal blue-green path.

## Alternatives considered

| Option | Advantages | Disadvantages | Why not chosen |
|---|---|---|---|
| Dedicated one-shot migrator with database lock | One writer, visible deployment stage, repeatable; keeps both colors compatible | Requires a migration command in each service and deployment orchestration | Chosen |
| Migrate on every application startup | Simple container entrypoint | Both colors and restarts can race; failures obscure which image changed the schema | Unsafe for the shared database |
| Automatically reverse migrations on rollback | Appears to restore the prior schema | Can lose data written after migration and may not undo non-reversible changes | Violates the recovery guarantee |

## Consequences

- **Positive:** Schema changes have an auditable deployment stage, and image rollback remains possible while both colors share a compatible schema.
- **Negative / accepted cost:** Destructive changes require more than one release. A failed deployment can leave an additive migration applied even when the new color never receives traffic.
- **Follow-up:** Implement a migration command for each database owner and invoke it from `scripts/deploy-production.sh` after backup and before target startup; remove any production `MIGRATE_ON_START` behavior. Update `deploy/prod/README.md` and the rollback runbook when implemented. The current script does not yet fulfil this ADR.

## Verification

In a disposable stack with the old color serving, deploy an image with an additive migration and confirm that the old color still answers and the new color passes smoke. Invoke the migrator twice and concurrently, then verify each migration ID applied once. Force a migration failure and verify that the proxy remains on the old color. Force a new-color smoke failure after a successful migration and verify that image rollback works without down migration. Record the commands, run IDs and observed outcomes in deployment evidence before claiming P-2/P-3 complete.

## AI use

Codex drafted the decision from the deployment plan, `ticket-purchase` DD-04/R-09 and the current scripts. Gonçalo requested the remaining work; repository review accepts or changes this proposal before the migration implementation.
