/** Same limit as `genreList` in otakudesu-be/src/lib/shared/validate.ts. */
export const MAX_GENRES = 5;

/** `?genre=a,b` or a repeated `?genre=a&genre=b`, which Next hands over as an array. */
export const parseGenres = (value?: string | string[]): string[] =>
  String(value ?? "").split(",").filter(Boolean);

/** Sorted, so every order of the same choice is one URL and one cache entry. */
export const toggleGenre = (selected: string[], slug: string): string[] =>
  selected.includes(slug) ? selected.filter((entry) => entry !== slug) : [...selected, slug].sort();
