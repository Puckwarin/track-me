# Track Me V1 — Data Model & Migration

## เป้าหมาย

กำหนด schema version `1.0` สำหรับข้อมูลผู้ใช้ทั้ง 18 collections และแปลง record จากรูปแบบ legacy โดยรักษา record ID และข้อมูลที่ไม่รู้จักไว้ใน `legacyFields` เพื่อไม่ทิ้งข้อมูลที่ยังไม่ถูก map

## Source of truth

- Schema: `src/migration/schema/v1.js`
- Type/date/timestamp validation: `src/migration/migrationValidator.js`
- Migration engine: `src/migration/migrationEngine.js`
- Registry: `src/migration/migrationRegistry.js`
- Migration transforms: `src/migration/migrations/*-v1.js`
- Backup preview and restore validation: `src/migration/backupRestore.js`

## Collection coverage

| Collection | Legacy → V1 migration |
|---|---|
| food_records | legacy-to-v1.js |
| period_records | period-v1.js |
| body_records | body-v1.js |
| symptom_records | symptom-v1.js |
| custom_foods | extended-v1.js |
| skincare_products | skincare-v1.js |
| skin_records | skincare-v1.js |
| ingredient_blacklist | extended-v1.js |
| pet_profiles | pet-v1.js |
| pet_care_records | pet-v1.js |
| pet_food_records | pet-v1.js |
| tracked_products | extended-v1.js |
| replacement_records | extended-v1.js |
| workout_records | activity-v1.js |
| workout_templates | activity-v1.js |
| expense_records | activity-v1.js |
| settings | extended-v1.js |
| lab_records | extended-v1.js |

The test suite asserts that the schema entity keys match the application collection registry and exercises the added mappings using synthetic records. This is code-level fixture coverage, not proof that every real production record has been sampled or migrated.

## Migration contract

1. Input is checked against the declared collection and required legacy fields.
2. A registered `legacy → 1.0` transform runs without mutating the input.
3. The output is validated against the V1 schema.
4. The original document ID is retained; transforms do not silently deduplicate records.
5. Unknown fields are preserved under `legacyFields` when the transform uses `withLegacyFields`.
6. Invalid records are returned as privacy-safe failures with collection-local index and reason, not record content or ID.
7. Duplicate IDs are reported separately. The engine does not arbitrarily choose a winner.

## Important compatibility notes

- Schema validation is a client-side data contract; Firestore Security Rules remain the server-side authorization boundary.
- The migration engine is a deterministic transform/planning layer. It does not automatically scan or write production Firestore data.
- No production data migration, destructive cleanup, or Firebase Rules deployment is performed by this branch.
- A real account migration requires a non-production fixture/export, a backup, an explicit write plan, idempotency verification, rollback strategy, and separate owner approval.
- Some nested business structures are typed as object/array at this stage. Their inner schemas need domain-specific validation before they can be treated as fully strict contracts.
- Legacy Firestore Timestamp values must be normalized by the export/serialization boundary before they are validated as UTC ISO strings.

## Current completion boundary

The V1 schema registry and legacy transform registry cover all declared application collections at the top level. This does not establish that all UI workflows use the V1 repository yet, nor does it establish full end-to-end migration, production data parity, or browser QA. Those remain separate acceptance gates.
