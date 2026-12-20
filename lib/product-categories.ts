export const categoryOptions = {
  watches: ["WATCHES", "ACCESSORIES"],
  culture: ["MUSIC_MERCH", "FOOTWEAR", "CLOTHING", "FILM_CINEMA", "MUSIC_VINYL", "ACCESSORIES"],
};

// Keep existing single-category records readable without a catalog migration.
export function categories(value: string | null | undefined) {
  return [...new Set((value ?? "").split(",").map(x => x.trim().toUpperCase()).filter(Boolean))];
}

export function sizeCategory(value: string) {
  return categories(value).find(x => x === "CLOTHING" || x === "FOOTWEAR");
}

export function toggleCategory(value: string, option: string) {
  const list = categories(value);
  if (list.includes(option)) {
    return list.filter(x => x !== option).join(", ");
  }
  return list.length >= 3 ? value : [...list, option].join(", ");
}

export function validCategories(value: string, store: unknown) {
  const list = categories(value);
  if (!value.includes(",")) return list.length === 1;
  return list.length === value.split(",").length && list.length <= 3 &&
    Object.entries(categoryOptions).some(([key, options]) =>
      (!store || store === key) && list.every(x => options.includes(x)));
}
