import React from "react"

/** Opens the spend log: the text control the wealth tiles share. */
export default function LogSpendButton({
  onClick,
}: {
  onClick: () => void
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-sm text-xs text-wealth-600 hover:text-wealth-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-wealth-500"
    >
      Log spend
    </button>
  )
}
