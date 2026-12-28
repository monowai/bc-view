import { useCallback, useState } from "react"
import { mutate } from "swr"
import { Transaction } from "types/beancounter"
import { holdingKey } from "@utils/api/fetchHelper"
import { deleteTrn } from "@utils/api/client/trns"
import { parseWarnings } from "@utils/trns/tradeSubmit"

interface TrnListDelete {
  deletePending: boolean
  requestDelete: (trn: Transaction) => void
  cancelDelete: () => void
  confirmDelete: () => Promise<void>
  /** What the last delete said to check, until dismissed. */
  warnings: string[]
  dismissWarnings: () => void
}

/** Delete-with-confirmation for a transaction list row. */
export function useTrnListDelete(refresh: () => unknown): TrnListDelete {
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string
    portfolioCode: string
  } | null>(null)

  const [warnings, setWarnings] = useState<string[]>([])
  const dismissWarnings = useCallback((): void => setWarnings([]), [])

  const requestDelete = useCallback((trn: Transaction): void => {
    setDeleteTarget({ id: trn.id, portfolioCode: trn.portfolio.code })
  }, [])

  const cancelDelete = useCallback((): void => setDeleteTarget(null), [])

  const confirmDelete = useCallback(async (): Promise<void> => {
    if (!deleteTarget) return
    try {
      const response = await deleteTrn(deleteTarget.id)
      if (response.ok) {
        setTimeout(() => {
          mutate(holdingKey(deleteTarget.portfolioCode, "today"))
          refresh()
        }, 1500)
        setWarnings(await parseWarnings(response))
      }
    } catch (err) {
      console.error("Error deleting transaction:", err)
    } finally {
      setDeleteTarget(null)
    }
  }, [deleteTarget, refresh])

  return {
    deletePending: deleteTarget !== null,
    requestDelete,
    cancelDelete,
    confirmDelete,
    warnings,
    dismissWarnings,
  }
}
