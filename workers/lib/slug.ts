/**
 * Slug helper, duplicated from src/lib/slug.ts on purpose: the worker compiles
 * with its own tsconfig/rootDir, so reaching into the Next app's src tree would
 * break `tsc -p workers`. Keep the two identical if you change either.
 */
const TRANSLITERATE: Record<string, string> = {
  æ: "ae",
  ø: "o",
  å: "a",
  ß: "ss",
  œ: "oe",
  đ: "d",
  ł: "l",
};

export function slugify(input: string, max = 70): string {
  const base = (input ?? "")
    .toLowerCase()
    .replace(/[æøåßœđł]/g, (c) => TRANSLITERATE[c] ?? c)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return base.slice(0, max).replace(/-+$/g, "");
}
