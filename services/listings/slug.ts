/** Builds the canonical public identifier for a property. */
export function getListingSlugId(property: { slug?: string | null; id: string }): string {
  return `${property.slug?.trim() ?? ''}--${property.id}`;
}

/** Splits the final slug/id separator, leaving any earlier `--` inside the slug. */
export function parseListingSlugId(value: string): { slug: string; id: string } | null {
  const separator = value.lastIndexOf('--');
  if (separator < 0 || separator + 2 >= value.length) return null;

  return {
    slug: value.slice(0, separator),
    id: value.slice(separator + 2),
  };
}

// Match both stored representations of an empty slug while always constraining by listing ID.
export function listingSlugWhere(value?: string | null) {
  if (!value?.trim()) return null;
  const parsed = parseListingSlugId(value.trim());
  if (!parsed) return null;
  if (parsed.slug === '') {
    return {
      id: parsed.id,
      OR: [{ slug: '' }, { slug: null }],
    };
  }
  return {
    id: parsed.id,
    slug: parsed.slug,
  };
}
