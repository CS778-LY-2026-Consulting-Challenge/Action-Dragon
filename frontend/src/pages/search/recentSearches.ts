// Recent searches live in this browser only (no API involved), as in the design.
const KEY = 'actiondragon.recentSearches';
const MAX = 6;

export function readRecent(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string').slice(0, MAX)
      : [];
  } catch {
    return [];
  }
}

export function saveRecent(list: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage can be full or blocked; recent searches are optional.
  }
}

/** Puts term first, without duplicates (ignoring case), keeping at most six. */
export function addRecent(list: string[], term: string): string[] {
  const value = term.trim();
  if (!value) return list;
  const rest = list.filter((item) => item.toLowerCase() !== value.toLowerCase());
  return [value, ...rest].slice(0, MAX);
}
