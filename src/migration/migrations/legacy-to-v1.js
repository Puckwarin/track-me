export const LEGACY_TO_V1_FOOD = Object.freeze({
  collection: 'food_records',
  sourceVersion: 'legacy',
  targetVersion: '1.0',
  transform(record) {
    const known = new Set([
      'id', 'date', 'meal', 'meal_type', 'mealId', 'name', 'calories', 'protein', 'carbs', 'fat',
      'sugar', 'sodium', 'quantity', 'portionUnit', 'gramsPerUnit', 'unitNutrition', 'weighedGrams',
      'edibleFraction', 'edibleGrams', 'edibleUnitGrams', 'edibleFractionSource', 'customFoodId',
      'copiedFrom', 'createdAt', 'updatedAt', 'timestamp'
    ]);
    const legacyFields = Object.fromEntries(
      Object.entries(record).filter(([key]) => !known.has(key))
    );
    return {
      ...Object.fromEntries(
        [...known]
          .filter(key => Object.hasOwn(record, key) && !['id', 'date', 'name', 'createdAt', 'updatedAt', 'timestamp'].includes(key) && record[key] !== null)
          .map(key => [key, record[key]])
      ),
      id: record.id,
      date: record.date,
      name: record.name,
      ...(Object.hasOwn(record, 'createdAt')
        ? { createdAt: record.createdAt }
        : Object.hasOwn(record, 'timestamp') ? { createdAt: record.timestamp } : {}),
      ...(Object.hasOwn(record, 'updatedAt') && { updatedAt: record.updatedAt }),
      ...(Object.keys(legacyFields).length > 0 && { legacyFields }),
      schemaVersion: '1.0'
    };
  }
});
