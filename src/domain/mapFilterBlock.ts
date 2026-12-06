const COMMENT = "# Paste this block above the first Show that matches maps.";

export function buildMapFilterBlock(modTexts: readonly string[]): string {
  const rules = modTexts
    .map((text) => text.trim())
    .filter((text) => text.length > 0)
    .map(
      (text) =>
        `Hide\n    Class "Maps"\n    Corrupted True\n    HasExplicitMod ${quoteFilterText(text)}`,
    );
  if (rules.length === 0) return `${COMMENT}\n`;
  return `${COMMENT}\n\n${rules.join("\n\n")}\n`;
}

function quoteFilterText(text: string): string {
  return `"${text.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}
