type GemTrade = { name: string; level: number; quality: number };

export function buildGemTradeUrl(gem: GemTrade, league: string): string {
  const name = gem.name.trim();
  if (name.length === 0) return "";
  return tradeUrl(league, {
    query: {
      status: { option: "online" },
      type: name,
      stats: [{ type: "and", filters: [] }],
      filters: {
        type_filters: {
          filters: {
            category: { option: "gem" },
          },
        },
        misc_filters: {
          filters: {
            gem_level: { min: gem.level },
            quality: { min: gem.quality },
          },
        },
      },
    },
    sort: { price: "asc" },
  });
}

export function buildUniqueTradeUrl(name: string, league: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) return "";
  return tradeUrl(league, {
    query: {
      status: { option: "online" },
      name: trimmed,
      stats: [{ type: "and", filters: [] }],
      filters: {
        type_filters: {
          filters: {
            rarity: { option: "unique" },
          },
        },
      },
    },
    sort: { price: "asc" },
  });
}

function tradeUrl(league: string, query: unknown): string {
  const trimmed = league.trim();
  if (trimmed.length === 0) return "";
  return `https://www.pathofexile.com/trade/search/${encodeURIComponent(trimmed)}?q=${encodeURIComponent(JSON.stringify(query))}`;
}
