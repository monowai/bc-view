import React, { useState, useRef, useEffect, useCallback } from "react"
import Link from "next/link"
import CountBadge from "@components/ui/CountBadge"
import {
  currentItem,
  navKey,
  pendingOf,
  type BadgeCounts,
  type NavAction,
  type NavItem,
  type NavTone,
} from "./headerMenu"

export const BAR_FOCUS =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"

// Active-item colors. Text uses the 700 tier so it clears 4.5:1 on the matching
// -50 background (600 fails for independence/invest). No left-stripe accent —
// the tinted background + colored text carry the active state (see DESIGN.md:
// no border-left > 1px as a colored stripe).
const toneColors: Record<NavTone, { bg: string; text: string }> = {
  wealth: { bg: "bg-wealth-50", text: "text-wealth-700" },
  invest: { bg: "bg-invest-50", text: "text-invest-700" },
  independence: { bg: "bg-independence-50", text: "text-independence-700" },
}

const untonedColor = {
  bg: "bg-gray-50",
  text: "text-gray-700",
}

// One nav entry — shared by the desktop dropdowns and the mobile drawer so
// both surfaces keep the same vocabulary. `dense` is the desktop dropdown
// sizing; the drawer gets roomier tap targets.
export function NavItemRow({
  item,
  active,
  tone,
  dense = false,
  pending = 0,
  onNavigate,
  onAction,
}: {
  item: NavItem
  active: boolean
  pending?: number
  tone?: NavTone
  dense?: boolean
  onNavigate: () => void
  onAction: (action: NavAction) => void
}): React.ReactElement {
  const colors = tone ? toneColors[tone] : untonedColor
  // Shared .menu-row vocabulary (globals.css). The drawer only adds a taller
  // tap target; the active state is the section's tint, which as a utility
  // outranks the row's hover.
  const rowClass = `menu-row ${dense ? "" : "py-2.5"} ${
    active ? `${colors.bg} ${colors.text} font-medium` : ""
  }`
  const icon = (
    <i
      aria-hidden="true"
      className={`fas ${item.icon} menu-icon ${active ? colors.text : ""}`}
    ></i>
  )
  const divider = item.dividerBefore && (
    <div role="separator" className="menu-sep" />
  )
  if (item.action) {
    const action = item.action
    return (
      <>
        {divider}
        <button
          type="button"
          onClick={() => {
            onNavigate()
            onAction(action)
          }}
          className={rowClass}
        >
          {icon}
          {item.label}
        </button>
      </>
    )
  }
  return (
    <>
      {divider}
      <Link href={item.href} onClick={onNavigate} className={rowClass}>
        {icon}
        {item.label}
        {pending > 0 && <CountBadge count={pending} className="ml-auto" />}
      </Link>
    </>
  )
}

const PANEL_SIDE = {
  left: { edge: "left-0", origin: "origin-top-left" },
  right: { edge: "right-0", origin: "origin-top-right" },
}

// A bar dropdown — opens on hover with a close delay, click also toggles.
// `items` are the entries this user is offered; with none, nothing renders.
// `triggerClass` styles the trigger from whether the list is open and whether
// the current page is one of its links.
export default function HeaderDropdown({
  title,
  items,
  tone,
  here,
  counts,
  triggerClass,
  leadingIcon,
  align = "left",
  onAction,
}: {
  title: string
  items: NavItem[]
  tone?: NavTone
  // The browser's path, query included (router.asPath).
  here: string
  counts?: BadgeCounts
  triggerClass: (open: boolean, current: boolean) => string
  leadingIcon?: React.ReactNode
  align?: keyof typeof PANEL_SIDE
  onAction: (action: NavAction) => void
}): React.ReactElement | null {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const closeTimerRef = useRef<NodeJS.Timeout | null>(null)
  // A mouse over the list has already opened it: a click on the name must
  // not close what the user is reaching for.
  const mouseOverRef = useRef(false)

  const cancelClose = useCallback((): void => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  const scheduleClose = useCallback((): void => {
    cancelClose()
    closeTimerRef.current = setTimeout(() => setIsOpen(false), 200)
  }, [cancelClose])

  useEffect(() => {
    return () => cancelClose()
  }, [cancelClose])

  // Close on click outside
  useEffect(() => {
    if (!isOpen) return () => {}
    function handleClickOutside(event: MouseEvent): void {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [isOpen])

  const current = currentItem(here, items)
  const pending = items.reduce((sum, item) => sum + pendingOf(item, counts), 0)
  const side = PANEL_SIDE[align]

  if (items.length === 0) return null

  return (
    <div
      className="relative"
      ref={dropdownRef}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") {
          mouseOverRef.current = true
          cancelClose()
          setIsOpen(true)
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") {
          mouseOverRef.current = false
          scheduleClose()
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && isOpen) {
          setIsOpen(false)
        }
      }}
    >
      <button
        onClick={() => setIsOpen(mouseOverRef.current || !isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="true"
        className={triggerClass(isOpen, current !== undefined)}
      >
        {leadingIcon}
        {title}
        {pending > 0 && (
          <>
            <span className="sr-only">{`, ${pending} to review`}</span>
            <span
              aria-hidden="true"
              className="absolute right-1.5 top-1 h-2 w-2 rounded-full bg-red-500 ring-2 ring-gray-800"
            />
          </>
        )}
        <i
          aria-hidden="true"
          className={`fas fa-chevron-down text-[9px] opacity-60 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
        ></i>
      </button>

      {isOpen && (
        // pt-1.5 instead of a margin: the gap stays inside the hover region,
        // so crossing from trigger to panel never starts the close timer.
        <div className={`absolute top-full z-50 pt-1.5 ${side.edge}`}>
          <div className={`menu-panel w-56 animate-menu-in ${side.origin}`}>
            {items.map((item) => (
              <NavItemRow
                key={navKey(item)}
                item={item}
                active={item === current}
                tone={tone}
                dense
                pending={pendingOf(item, counts)}
                onNavigate={() => setIsOpen(false)}
                onAction={onAction}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
