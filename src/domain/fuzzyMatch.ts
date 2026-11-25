import { normalizeModText } from "./normalize";

export type RankedMatch = { id: string; text: string; score: number };

export function levenshtein(left: string, right: string): number {
  if (left === right) return 0;
  if (left.length === 0) return right.length;
  if (right.length === 0) return left.length;

  const previous = new Array<number>(right.length + 1);
  const current = new Array<number>(right.length + 1);
  for (let column = 0; column <= right.length; column += 1) previous[column] = column;

  for (let row = 1; row <= left.length; row += 1) {
    current[0] = row;
    for (let column = 1; column <= right.length; column += 1) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      current[column] = Math.min(
        (current[column - 1] ?? 0) + 1,
        (previous[column] ?? 0) + 1,
        (previous[column - 1] ?? 0) + cost,
      );
    }
    for (let column = 0; column <= right.length; column += 1) previous[column] = current[column] ?? 0;
  }

  return previous[right.length] ?? 0;
}

export function score(query: string, candidateText: string): number {
  const normalizedQuery = normalizeModText(query);
  const normalizedCandidate = normalizeModText(candidateText);
  if (normalizedQuery.length === 0 || normalizedCandidate.length === 0) return 0;

  const maxLength = Math.max(normalizedQuery.length, normalizedCandidate.length);
  const levenshteinRatio = 1 - levenshtein(normalizedQuery, normalizedCandidate) / maxLength;
  const contained =
    normalizedCandidate.includes(normalizedQuery) || normalizedQuery.includes(normalizedCandidate);
  const containmentRatio = contained
    ? Math.min(normalizedQuery.length, normalizedCandidate.length) / maxLength
    : 0;
  return Math.max(levenshteinRatio, containmentRatio);
}

export function rankMatches(
  query: string,
  mods: Array<{ id: string; text: string }>,
): RankedMatch[] {
  return mods
    .map((mod, index) => ({ mod, index, matchScore: score(query, mod.text) }))
    .filter((row) => row.matchScore >= 0.4)
    .sort((left, right) => right.matchScore - left.matchScore || left.index - right.index)
    .slice(0, 3)
    .map((row) => ({ id: row.mod.id, text: row.mod.text, score: row.matchScore }));
}
