const translitMap: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya"
};

function translit(input: string): string {
  return input
    .split("")
    .map((char) => {
      const lower = char.toLowerCase();
      if (translitMap[lower]) {
        const out = translitMap[lower];
        return char === lower ? out : `${out.charAt(0).toUpperCase()}${out.slice(1)}`;
      }
      return char;
    })
    .join("");
}

function normalize(input: string): string {
  return translit(input)
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .toLowerCase();
}

export function buildLogin(fullName: string, groupCode?: string): string {
  const normalizedName = normalize(fullName);
  const normalizedGroup = groupCode ? normalize(groupCode) : undefined;
  if (normalizedGroup) {
    return `${normalizedGroup}_${normalizedName}`.slice(0, 40);
  }
  return normalizedName.slice(0, 40);
}
