import { useCallback, useState } from "react"

/** What the owner chose about selling property when money runs short. */
export interface PropertyChoice {
  /** Property is never sold for want of money. A planned sale still happens. */
  neverSell: boolean
  isSaving: boolean
  saveFailed: boolean
  setNeverSell: (neverSell: boolean) => void
}

/**
 * One choice for everything worked out from a journey, or from a plan in no
 * journey. A change is shown at once and stored right away; without `save`
 * there is nowhere to store it and it lasts as long as the page.
 */
export function usePropertyChoice({
  owner,
  stored,
  save,
}: {
  /** Id of the journey or plan: a change does not carry over to another. */
  owner: string
  /** Undefined from a svc-retire that stores no choice. */
  stored: boolean | undefined
  save?: (neverSell: boolean) => Promise<unknown>
}): PropertyChoice {
  const [picked, setPicked] = useState<{
    owner: string
    neverSell: boolean
    state: "saving" | "saved" | "failed"
  } | null>(null)
  const current = picked?.owner === owner ? picked : null
  const neverSell = current?.neverSell ?? stored ?? false

  const setNeverSell = useCallback(
    (next: boolean): void => {
      const pick = (state: "saving" | "saved" | "failed"): void =>
        setPicked({ owner, neverSell: next, state })
      if (!save) {
        pick("saved")
        return
      }
      pick("saving")
      save(next).then(
        () => pick("saved"),
        () => pick("failed"),
      )
    },
    [owner, save],
  )

  return {
    neverSell,
    isSaving: current?.state === "saving",
    saveFailed: current?.state === "failed",
    setNeverSell,
  }
}
