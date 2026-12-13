export type CanvasContext = {
  listingId: string;
  accountId: string;
};

// Confirm that a section payload is an object before using its fields.
function objectData(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw Object.assign(new Error('Section data must be an object.'), {
      code: 'invalid_data',
      status: 400,
    });
  }

  return value as Record<string, unknown>;
}

// Unwrap a named section when it arrives in a staged API envelope.
export function sectionData(value: unknown, section: string): Record<string, unknown> {
  const outer = objectData(value);
  const nested = outer[section];

  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    return nested as Record<string, unknown>;
  }

  return outer;
}
