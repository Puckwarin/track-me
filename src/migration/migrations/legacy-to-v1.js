export const LEGACY_TO_V1_FOOD = Object.freeze({
  collection: 'food_records',
  sourceVersion: 'legacy',
  targetVersion: '1.0',
  transform(record) {
    const known = new Set([
      'id', 'date', 'meal', 'meal_type', 'mealId', 'name', 'calories', 'protein', 'carbs', 'fat',
      'sugar', 'sodium', 'quantity', 'portionUnit', 'gramsPerUnit', 'unitNutrition', 'weighedGrams',
      'edibleFraction', 'edibleGrams', 'edibleUnitGrams', 'edibleFractionSource', 'customFoodId',
      'copiedFrom', 'createdAt', 'updatedAt'
    ]);
    const legacyFields = Object.fromEntries(
      Object.entries(record).filter(([key]) => !known.has(key))
    );
    return {
      id: record.id,
      date: record.date,
      name: record.name,
      ...(Object.hasOwn(record, 'meal') && { meal: record.meal }),
      ...(Object.hasOwn(record, 'calories') && { calories: record.calories }),
      ...(Object.hasOwn(record, 'protein') && { protein: record.protein }),
      ...(Object.hasOwn(record, 'carbs') && { carbs: record.carbs }),
      ...(Object.hasOwn(record, 'fat') && { fat: record.fat }),
      ...(Object.hasOwn(record, 'createdAt')
        ? { createdAt: record.createdAt }
        : Object.hasOwn(record, 'timestamp') ? { createdAt: record.timestamp } : {}),
      ...(Object.hasOwn(record, 'updatedAt') && { updatedAt: record.updatedAt }),
      ...(Object.keys(legacyFields).length > 0 && { legacyFields }),
      schemaVersion: '1.0'
    };
  }
});
