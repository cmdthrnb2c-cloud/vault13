// Inventory records use both keys even when only one option is offered.
export const defaultColor = "Үндсэн";
export const oneSize = "One Size";
export function colorOnly(variant?: { sizes: { size: string }[] } | null) {
  return variant?.sizes.length === 1 && variant.sizes[0].size === oneSize;
}

export function updateSizes(
  rows: { size: string; stock: number }[],
  options: string[],
  remove: boolean,
) {
  const sizes = rows.filter((row) => row.size && row.size !== oneSize);
  const next = remove
    ? sizes.filter((row) => !options.includes(row.size))
    : [...sizes];
  if (!remove) {
    for (const size of options) {
      if (!next.some((row) => row.size === size)) next.push({ size, stock: 0 });
    }
  }
  return next.length ? next : [{ size: oneSize, stock: 0 }];
}
