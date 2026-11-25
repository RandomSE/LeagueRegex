const DELETED = new Set(["#", "%", "+"]);

export function normalizeModText(text: string): string {
  let spaced = "";
  for (const character of text.toLowerCase()) {
    if (DELETED.has(character) || (character >= "0" && character <= "9")) continue;
    if (/\p{L}/u.test(character)) {
      spaced += character;
      continue;
    }
    spaced += " ";
  }
  return spaced.replace(/ +/g, " ").trim();
}
