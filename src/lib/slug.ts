/**
 * URL slug helpers. One implementation for the app side and the workers.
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

/**
 * Lowercase, accent-stripped, hyphenated, length-capped.
 * `Coach Tabby 26 — Black` → `coach-tabby-26-black`
 */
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

/**
 * Slug that is guaranteed free, per the caller's `taken` probe.
 * Appends `-2`, `-3`, … so a second black Tabby never collides with the first.
 */
export async function uniqueSlug(
  base: string,
  taken: (candidate: string) => Promise<boolean>,
  max = 70,
): Promise<string> {
  const root = slugify(base, max) || "item";
  let candidate = root;
  let n = 2;
  while (await taken(candidate)) {
    const suffix = `-${n++}`;
    candidate = `${root.slice(0, max - suffix.length)}${suffix}`;
  }
  return candidate;
}

/** `<name>-<sku>` — the shape `/bag/[slug]` expects for a findable product URL. */
export function productSlug(name: string, sku?: string | null): string {
  return slugify(sku ? `${name} ${sku}` : name) || "product";
}
