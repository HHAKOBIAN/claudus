/** Scores a match of every letter of `query` in order. Higher is better, -1 is no match. */
export function score(query: string, text: string): number {
  const q = query.toLowerCase().replace(/\s+/g, '')
  if (!q) return 0
  const t = text.toLowerCase()
  const whole = t.indexOf(q)
  if (whole >= 0) return 1000 - whole - t.length * 0.1 + (/[\/._\- ]/.test(t[whole - 1] ?? '/') ? 200 : 0)
  let at = -1
  let total = 0
  for (const ch of q) {
    const next = t.indexOf(ch, at + 1)
    if (next < 0) return -1
    total += next === at + 1 ? 8 : 1
    if (/[\/._\- ]/.test(t[next - 1] ?? '/')) total += 5
    at = next
  }
  return total
}

export function rank<T>(query: string, items: T[], text: (item: T) => string, limit = 200): T[] {
  if (!query.trim()) return items.slice(0, limit)
  return items
    .map((item) => ({ item, s: score(query, text(item)) }))
    .filter((r) => r.s >= 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((r) => r.item)
}
