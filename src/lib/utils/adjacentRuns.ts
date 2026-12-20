/** Neighbours that share a key, in the order they came. */
export interface Run<T, K> {
  key: K
  items: T[]
}

/**
 * Splits [items] into runs of neighbours with the same [keyOf]. Nothing is
 * sorted: a key that comes back later starts a new run.
 */
export function adjacentRuns<T, K>(
  items: T[],
  keyOf: (item: T) => K,
): Run<T, K>[] {
  const runs: Run<T, K>[] = []
  for (const item of items) {
    const key = keyOf(item)
    const last = runs.at(-1)
    if (last && last.key === key) last.items.push(item)
    else runs.push({ key, items: [item] })
  }
  return runs
}
