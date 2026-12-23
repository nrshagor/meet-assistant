// Remembered only in this browser, so someone who closes the tab can find their summary again.
export type Recent = { id: string; name: string; at: number };
const KEY = "recent-meetings";

export function readRecent(): Recent[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function save(list: Recent[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 10))); } catch { /* storage is off */ }
}

export const remember = (r: Recent) => save([r, ...readRecent().filter((x) => x.id !== r.id)]);
export const forget = (id: string) => save(readRecent().filter((x) => x.id !== id));
