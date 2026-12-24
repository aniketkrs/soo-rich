// A short one-use browser-memory handoff of the authoritative saved score.
// No localStorage/sessionStorage, email, user words, or private result payload.
// Store only the score + exact token temporarily to avoid showing the wrong
// score during navigation; the result route still revalidates with the server.
let recent: { token: string; score: number; at: number } | null = null;
export function rememberSavedScore(token: string, score: unknown) {
  if (typeof window === "undefined") return;
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(token) ||
      typeof score !== "number" || !Number.isInteger(score) || score < 0 || score > 100) {
    recent = null;
    return;
  }
  recent = { token, score, at: Date.now() };
}
export function takeSavedScore(token: string): number | null {
  if (typeof window === "undefined") return null;
  const value = recent;
  recent = null;
  return value && value.token === token && Date.now() - value.at <= 20_000 ? value.score : null;
}
