import { useState } from "react"

/**
 * Runs [save], then rereads with [refresh] whether or not it succeeded: whatever did
 * save then shows as current, so it is no longer a change and a retry cannot post it
 * twice. A failed reread is ignored; the save's own outcome is what is reported.
 */
export async function saveThenRefresh(
  save: () => Promise<void>,
  refresh: () => Promise<unknown>,
): Promise<void> {
  try {
    await save()
  } finally {
    await refresh().catch(() => undefined)
  }
}

interface UseBulkSaveOptions {
  refresh: () => Promise<unknown>
  /** Drops the entered edits; called only when the save succeeds. */
  clear: () => void
  /** Called after every attempt: part of a failed save may still have landed. */
  onSaved?: () => void
  fallbackError: string
}

/** One Save for a table of edits: saving state, the failure, and `run`. */
export function useBulkSave({
  refresh,
  clear,
  onSaved,
  fallbackError,
}: UseBulkSaveOptions): {
  isSaving: boolean
  error: string | null
  run: (save: () => Promise<void>) => Promise<void>
} {
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (save: () => Promise<void>): Promise<void> => {
    setIsSaving(true)
    setError(null)
    try {
      await saveThenRefresh(save, refresh)
      clear()
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackError)
    } finally {
      onSaved?.()
      setIsSaving(false)
    }
  }

  return { isSaving, error, run }
}
