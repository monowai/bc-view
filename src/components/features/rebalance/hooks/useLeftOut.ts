import { useCallback, useMemo, useState } from "react"
import { ExecutionDto } from "types/rebalance"

/** The assets whose trades the user leaves out of a partly booked rebalance. */
export function useLeftOut(
  execution: Pick<ExecutionDto, "actions"> | null | undefined,
): {
  leftOut: string[]
  toggleLeftOut: (assetId: string) => void
  resetLeftOut: () => void
} {
  const [picked, setPicked] = useState<string[]>([])
  const allowed = execution?.actions?.leaveOut
  // One found to be booked after all cannot be left out, and asking again
  // would only have the whole commit refused.
  const leftOut = useMemo(
    () => picked.filter((id) => allowed?.includes(id)),
    [picked, allowed],
  )
  const toggleLeftOut = useCallback((assetId: string): void => {
    setPicked((prev) =>
      prev.includes(assetId)
        ? prev.filter((id) => id !== assetId)
        : [...prev, assetId],
    )
  }, [])
  const resetLeftOut = useCallback((): void => setPicked([]), [])
  return { leftOut, toggleLeftOut, resetLeftOut }
}
