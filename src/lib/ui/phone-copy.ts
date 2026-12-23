// On a deployment each server copy keeps its own short-lived data, so the phone keeps a copy of its own card.
const keyFor = (token: string) => "soo-me:" + token;
export function savePhoneCopy(token: string, me: unknown) {
  try { localStorage.setItem(keyFor(token), JSON.stringify(me)); } catch {}
}
export function readPhoneCopy<T = unknown>(token: string): T | null {
  try { const raw = localStorage.getItem(keyFor(token)); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
}
export function dropPhoneCopy(token: string) {
  try { localStorage.removeItem(keyFor(token)); } catch {}
}
