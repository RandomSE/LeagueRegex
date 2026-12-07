import priceFile from "../data/currency-prices.json" with { type: "json" };

export function pricesFromNinja(payload: unknown): Record<string, number> {
  if (typeof payload !== "object" || payload === null) return {};
  const lines = (payload as { lines?: unknown }).lines;
  if (!Array.isArray(lines)) return {};
  const prices: Record<string, number> = {};
  for (const line of lines) {
    if (typeof line !== "object" || line === null) continue;
    const record = line as { currencyTypeName?: unknown; chaosEquivalent?: unknown };
    const name = record.currencyTypeName;
    const value = record.chaosEquivalent;
    if (typeof name !== "string" || name.length === 0) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
    prices[name] = value;
  }
  return prices;
}

export function chaosPriceInputs(prices: Record<string, number>): Record<string, string> {
  const inputs: Record<string, string> = {};
  for (const [name, value] of Object.entries(prices)) {
    if (Number.isFinite(value) && value > 0) inputs[name] = String(value);
  }
  return inputs;
}

export function loadCurrencyPrices(): Record<string, string> {
  const prices = priceFile.prices ?? {};
  return chaosPriceInputs(prices);
}

export function currencyPriceLeague(): string {
  return typeof priceFile.league === "string" ? priceFile.league : "";
}
