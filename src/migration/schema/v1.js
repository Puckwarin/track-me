export const SCHEMA_V1 = Object.freeze({
  version: '1.0',
  timestampConvention: 'UTC ISO-8601 strings; local calendar dates use YYYY-MM-DD',
  ownership: 'Every user-scoped document is isolated by account UID; user ownership must be enforced by data-access rules.',
  entities: Object.freeze({
    food_records: { required: ['id', 'date', 'name'], fields: { id: 'string', date: 'calendar-date', name: 'string', calories: 'number', protein: 'number', carbs: 'number', fat: 'number', createdAt: 'timestamp', updatedAt: 'timestamp' } },
    period_records: { required: ['id', 'start'], fields: { id: 'string', start: 'calendar-date', end: 'calendar-date|null', flow: 'string', note: 'string' } },
    body_records: { required: ['id', 'date'], fields: { id: 'string', date: 'calendar-date', weight: 'number', sleepHours: 'number', sleepMinutes: 'integer', steps: 'integer', note: 'string' } },
    symptom_records: { required: ['id', 'date'], fields: { id: 'string', date: 'calendar-date', symptoms: 'object', mood: 'integer', stress: 'integer', note: 'string' } },
    expense_records: { required: ['id', 'date', 'amount'], fields: { id: 'string', date: 'calendar-date', amount: 'number', category: 'string', type: 'string', merchant: 'string', note: 'string' } },
    workout_records: { required: ['id', 'date', 'type'], fields: { id: 'string', date: 'calendar-date', type: 'string', status: 'string', durationMin: 'number', note: 'string' } },
    pet_profiles: { required: ['id', 'name'], fields: { id: 'string', name: 'string', kind: 'string', birthDate: 'calendar-date|null', weightKg: 'number' } },
    pet_care_records: { required: ['id', 'date', 'type'], fields: { id: 'string', petId: 'string', date: 'calendar-date', type: 'string', note: 'string' } },
    settings: { required: ['id'], fields: { id: 'string' } }
  })
});
