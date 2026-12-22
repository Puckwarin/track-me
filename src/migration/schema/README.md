# Initial New Data Model - Schema 1.0

This schema is an initial migration target derived from Track Me features that already exist in the application. It is intentionally separate from Firestore and may evolve independently.

## Entities

- `food_records`: dated food entries.
- `period_records`: period intervals.
- `body_records`: dated body, sleep, and activity measurements.
- `symptom_records`: dated symptom and mood entries.
- `expense_records`: dated financial transactions.
- `workout_records`: dated workout sessions.
- `pet_profiles`: pet identity and measurement profiles.
- `pet_care_records`: dated pet care events.
- `settings`: account/application settings documents.

## Supported legacy-to-1.0 migrations

The migration registry currently includes source-version `legacy` mappings for:

- `body_records`: source fields come from `SANITIZERS.body_records`. Required legacy fields are `id` and `date`, plus at least one recognized measurement. Optional measurements and metadata are copied when present; malformed present values fail rather than being coerced.
- `period_records`: source fields come from `SANITIZERS.period_records`; `start` is required and `end`, if present, must be a valid later-or-equal calendar date. Legacy `timestamp` is mapped to `createdAt`.
- `symptom_records`: source fields come from `SANITIZERS.symptom_records`; `id` and `date` are required. `symptoms`, when present, must be an object.
- `skincare_products`: source fields come from `SANITIZERS.skincare_products`; `id` and non-empty `name` are required. Optional calendar dates and PAO months are validated.
- `skin_records`: source fields come from `SANITIZERS.skin_records`; `id` and `date` are required and `symptoms`, when present, must be an object.
- `pet_profiles`: source fields come from `SANITIZERS.pet_profiles`; `id`, non-empty `name`, and positive numeric `weightKg` are required.
- `pet_care_records`: source fields come from `SANITIZERS.pet_care_records`; `id`, `date`, and non-empty `type` are required. Legacy `timestamp` is mapped to `createdAt`.
- `pet_food_records`: source fields come from `SANITIZERS.pet_food_records`; `id`, `date`, non-empty `name`, and positive numeric `grams` are required.

Known fields are mapped explicitly. Unknown fields are preserved in `legacyFields`, where the migration implementation considers preservation safe. Duplicate IDs are reported and are not silently deduplicated. Conflicting duplicate records are migrated independently.

Historical-format evidence is limited to aliases visibly used by the current sanitizer (for example `timestamp` -> `createdAt`). No additional undocumented historical formats are inferred.

## Timestamp hardening

- `timestamp` is a legacy instant alias evidenced in the application sanitizers.
- If `createdAt`/`updatedAt` is absent, a valid legacy `timestamp` is mapped to `createdAt` (or `updatedAt` for symptom/skin records whose source sanitizer uses timestamp for updates).
- If both forms are present, both source values are preserved: the canonical field remains in the migrated record and legacy `timestamp` is retained in `legacyFields.timestamp`.
- `timestamp`, `createdAt`, and `updatedAt` must be ISO timestamps; calendar dates remain `YYYY-MM-DD`.

## UTC timestamp rule

Canonical timestamps must be ISO-8601 strings with an explicit UTC marker: `Z`, `+00:00`, or `-00:00`. Timezone-less strings and offset timestamps are rejected. Calendar components and time components are checked rather than normalized; valid source strings are preserved exactly.

## Additional canonical domains

The schema 1.0 foundation also records canonical structures for `expense_records`, `workout_records`, `workout_templates`, and settings/preferences. These definitions are broader source-derived structures, not new migrations. Constraints not established by the existing sanitizers are intentionally omitted; settings documents are heterogeneous and require collection-specific legacy rules rather than a universal speculative shape.

## Backup and restore preview

Backups carry `schemaVersion: "1.0"` and an explicit full or partial scope. `previewBackupRestore` is a non-destructive dry-run: it performs no writes, reports duplicate/conflicting/malformed records and unknown fields, and always returns an empty operation list. Restore execution is intentionally not implemented in this foundation. Unknown fields may be present in preview records but unsupported canonical collections are reported rather than silently converted.

Relationships are represented by existing identifier fields, including `petId` on pet care records and optional application-defined identifiers on other records. This schema does not add inferred database-specific foreign-key constraints.

## Types and validation

- `id`: non-empty string.
- calendar dates: `YYYY-MM-DD` and must be an actual calendar date.
- timestamps: UTC ISO-8601 strings.
- numbers: finite JSON numbers within application-specific validation ranges.
- optional fields: omitted unless a migration rule explicitly supplies a default.
- required fields are listed in `v1.js`.

Local UI dates remain calendar dates; UTC timestamps are used for instants. Display-timezone conversion is performed by the application, not by the migration layer.

## Ownership and isolation

User-scoped records are owned by the authenticated account UID. Migration inputs must not be treated as proof of ownership, and access/storage isolation remains the responsibility of the application and data-access layer.

## Versioning

The target schema version is `1.0`. Migration modules declare explicit source and target versions. Future schemas should add/modify migration modules rather than changing legacy behavior in place.

## Legacy fields

Recognized fields are mapped explicitly. Unknown or unsupported fields are retained under `legacyFields` by migrations that support preservation. Legacy fields are never silently dropped. A migration must define an explicit rule before deleting or coercing data.

## Collection coverage report

| Collection | Canonical schema | Legacy migration | Status / unresolved ambiguity |
|---|---|---|---|
| `food_records` | Supported | Yes | Supported; legacy aliases evidenced by current sanitizer. |
| `period_records` | Supported | Yes | Supported. |
| `body_records` | Supported | Yes | Supported; body source requires at least one evidenced measurement. |
| `symptom_records` | Supported | Yes | Supported. |
| `custom_foods` | Unsupported | No | No migration foundation schema added; source evidence exists but canonical migration/field contract remains unresolved for this work package. |
| `skincare_products` | Supported | Yes | Supported. |
| `skin_records` | Supported | Yes | Supported. |
| `ingredient_blacklist` | Unsupported | No | Not represented canonically; legacy structure/requirements not established sufficiently for restore eligibility. |
| `pet_profiles` | Supported | Yes | Supported. |
| `pet_care_records` | Supported | Yes | Supported. |
| `pet_food_records` | Supported | Yes | Supported. |
| `tracked_products` | Unsupported | No | Canonical migration/schema intentionally omitted pending documented source contract. |
| `replacement_records` | Unsupported | No | Canonical migration/schema intentionally omitted pending documented source contract. |
| `workout_records` | Supported | No | Canonical entity in v1 schema; no legacy-to-v1 migration module. |
| `workout_templates` | Supported | No | Canonical entity in v1 schema; no legacy-to-v1 migration module. |
| `expense_records` | Supported | No | Canonical entity in v1 schema; no legacy-to-v1 migration module. |
| `settings` | Supported | No | Heterogeneous settings documents; no universal migration added. |
| `lab_records` | Unsupported | No | Canonical entity intentionally omitted; source format requires further evidence before restore eligibility. |

`SCHEMA_V1.entities` and `src/collections.js` must be compared during restore preview. Unsupported canonical entities or payload collections block `canRestore`; unsupported records are preserved for inspection where safe and are never silently discarded.

## Backup export scope

The application export's complete scope is `src/collections.js` (`COLLECTIONS`), the 18 collection names shared with the application's sanitizer/export contract. `SANITIZERS` currently has the same collection-name set. `buildBackupPayload()` uses `COLLECTIONS` as the explicit full-scope source of truth, ordered deterministically; partial scope is derived exactly from the non-empty data keys and sorted. The preview compares full scope declarations and payload keys against that same 18-name export contract. Unsupported canonical entities can still make a structurally complete full backup incompatible for restore.
