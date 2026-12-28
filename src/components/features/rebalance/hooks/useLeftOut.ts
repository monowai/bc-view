import { useCallback, useState } from "react"

/** The assets whose trades the user leaves out of a partly booked rebalance. */
export function useLeftOut(): {
  leftOut: string[]
  toggleLeftOut: (assetId: string) => void
  resetLeftOut: () => void
} {
  const [leftOut, setLeftOut] = useState<string[]>([])
  const toggleLeftOut = useCallback((assetId: string): void => {
    setLeftOut((prev) =>
      prev.includes(assetId)
        ? prev.filter((id) => id !== assetId)
        : [...prev, assetId],
    )
  }, [])
  const resetLeftOut = useCallback((): void => setLeftOut([]), [])
  return { leftOut, toggleLeftOut, resetLeftOut }
}
