import React from "react"
import Link from "next/link"

/** A grid of fixed-width cards that an AddTile closes. */
export const CARD_GRID_CLS =
  "grid grid-cols-1 gap-6 sm:grid-cols-[repeat(auto-fill,20rem)]"

const TILE_CLS =
  "flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 text-sm font-medium text-gray-500 transition-colors hover:border-independence-500 hover:text-independence-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-independence-500"

type AddTileProps = { label: string } & (
  { href: string; onClick?: never } | { onClick: () => void; href?: never }
)

/**
 * The quiet "add another" that follows a list of cards: the cards lead, and
 * this takes the next slot. An empty list leads with its own call to action.
 */
export default function AddTile({
  label,
  href,
  onClick,
}: AddTileProps): React.ReactElement {
  const body = (
    <>
      <i aria-hidden="true" className="fas fa-plus" />
      {label}
    </>
  )
  return href ? (
    <Link href={href} className={TILE_CLS}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={TILE_CLS}>
      {body}
    </button>
  )
}
