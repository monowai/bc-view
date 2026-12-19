import React, { useState } from "react"
import ConfirmDialog from "@components/ui/ConfirmDialog"

export interface DiscardPrompt {
  /** Closes at once when nothing changed; otherwise asks first. */
  requestClose: () => void
  /** Render once; holds the question while it is being asked. */
  prompt: React.ReactElement | null
}

/**
 * Guards a form's ways out. While [changed], closing asks "Discard your
 * changes?" and only Discard calls [onClose]; Keep editing, and Escape on the
 * question, return to the form as it was.
 */
export function useDiscardPrompt(
  changed: boolean,
  onClose: () => void,
): DiscardPrompt {
  const [asking, setAsking] = useState(false)
  return {
    requestClose: () => (changed ? setAsking(true) : onClose()),
    prompt: asking ? (
      <ConfirmDialog
        title="Discard your changes?"
        message="What you changed has not been saved."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        zClass="z-[70]"
        onConfirm={() => {
          setAsking(false)
          onClose()
        }}
        onCancel={() => setAsking(false)}
      />
    ) : null,
  }
}
