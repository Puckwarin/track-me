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
