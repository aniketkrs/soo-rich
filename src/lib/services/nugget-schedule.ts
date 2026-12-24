/** Hours recorded by confirmations made before follow-ups moved to minutes. Read only, never offered again. */
export function validNuggetHours(value: unknown): value is number[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 3
    && value.every((h, i) => Number.isInteger(h) && h >= 1 && h <= 24 && (!i || h > value[i - 1]));
}
