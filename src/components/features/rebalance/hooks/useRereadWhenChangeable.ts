import { useEffect } from "react"
import { rereadExecution } from "@utils/api/client/rebalance"
import { ExecutionDto } from "types/rebalance"

/** The least wait, for when this clock is ahead of the server's. */
const MIN_WAIT_MS = 10_000

/** Reads the execution again at the time from which the server may let it be changed. */
export function useRereadWhenChangeable(
  execution: ExecutionDto | null,
  onReread: (execution: ExecutionDto) => void,
): void {
  useEffect(() => {
    const from = execution?.actions?.changeFrom
    if (!from) return undefined
    const wait = Math.max(Date.parse(from) - Date.now(), MIN_WAIT_MS)
    const timer = setTimeout(async () => {
      const reread = await rereadExecution(execution.id)
      if (reread) onReread(reread)
    }, wait)
    return () => clearTimeout(timer)
  }, [execution, onReread])
}
