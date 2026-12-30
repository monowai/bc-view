import { useEffect, useRef } from "react"
import { stableStringify } from "@lib/independence/report/inputKey"

/** Long enough for a slider being dragged to come to rest. */
const SETTLE_MS = 300

/**
 * Runs a stress test already on the page again when what it tested changes, so
 * it never stands beside figures of another scenario. Without one it runs none.
 */
export function useRetest(
  tested: unknown,
  hasTest: boolean,
  run: () => void,
): void {
  const inputs = stableStringify(tested)
  const testedInputs = useRef(inputs)
  useEffect(() => {
    if (testedInputs.current === inputs) return undefined
    if (!hasTest) {
      testedInputs.current = inputs
      return undefined
    }
    const timeoutId = setTimeout(() => {
      testedInputs.current = inputs
      run()
    }, SETTLE_MS)
    return () => clearTimeout(timeoutId)
  }, [inputs, hasTest, run])
}
