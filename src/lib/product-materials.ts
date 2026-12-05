const materials = ["Leather", "Suede", "Canvas", "Denim", "Shearling", "Satin", "Raffia", "Jacquard"] as const;
const patterns = materials.map((name) => ({ name, pattern: new RegExp("\\b" + name + "\\b", "i") }));

/** Only expose materials explicitly named in the catalog copy. */
export function catalogMaterials(name: string, description?: string | null) {
  const copy = [name, description].join(" ");
  return patterns.filter(({ pattern }) => pattern.test(copy)).map(({ name }) => name);
}

