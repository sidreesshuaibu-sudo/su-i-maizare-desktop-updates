/**
 * Recursively sanitizes an object or array to ensure it is completely safe for Firestore.
 * 
 * Firestore's setDoc and updateDoc reject any property that contains an `undefined` value,
 * whether at the root level, nested inside an object, or within an array of objects.
 * 
 * This utility:
 * 1. Omit any keys whose value is `undefined`.
 * 2. Recursively strips `undefined` from nested objects and arrays.
 * 3. Preserves valid falsy values: 0, false, empty strings, and null.
 * 4. Converts Date objects to ISO strings.
 */
export function sanitizeForFirestore<T>(data: T): T {
  if (data === undefined) {
    return undefined as unknown as T;
  }
  if (data === null || typeof data !== 'object') {
    return data;
  }
  if (data instanceof Date) {
    return data.toISOString() as unknown as T;
  }
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }

  const sanitized: Record<string, any> = {};
  for (const [key, value] of Object.entries(data as Record<string, any>)) {
    if (value !== undefined) {
      const cleanedValue = sanitizeForFirestore(value);
      if (cleanedValue !== undefined) {
        sanitized[key] = cleanedValue;
      }
    }
  }
  return sanitized as T;
}
