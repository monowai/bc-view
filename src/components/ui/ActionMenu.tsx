import React, { useEffect, useId, useRef, useState } from "react"

export interface ActionMenuItem {
  label: string
  icon?: string
  onSelect: () => void
  /** Renders in the loss hue and sits below a divider. */
  destructive?: boolean
  disabled?: boolean
  title?: string
}

/**
 * A single overflow control for secondary actions.
 *
 * Exists because this product kept laying out every action it had as a row of
 * equally-weighted buttons — the Independence page opened with eight of them
 * above the fold, none more important than another, before a single number.
 * One primary action stays on the page; everything else comes here.
 */
export default function ActionMenu({
  items,
  label = "More actions",
  align = "right",
  triggerClassName,
  icon = "fa-ellipsis",
  menuLabel = label,
  heading,
  emptyText,
  className = "relative",
  triggerProps,
}: {
  items: ActionMenuItem[]
  label?: string
  align?: "left" | "right"
  triggerClassName?: string
  /** The trigger's FontAwesome icon. */
  icon?: string
  /** Names the open menu, when it differs from the trigger. */
  menuLabel?: string
  /** A quiet line at the top of the open menu. */
  heading?: string
  /** Shown in the open menu when there is nothing to choose; without it, no menu at all. */
  emptyText?: string
  /** The wrapper's classes; it must stay a positioning context. */
  className?: string
  /** More for the trigger, such as `draggable` or `disabled`; the click stays the menu's. */
  triggerProps?: React.ButtonHTMLAttributes<HTMLButtonElement>
}): React.ReactElement | null {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const menuId = useId()

  const close = (restoreFocus = true): void => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (e: MouseEvent | TouchEvent): void => {
      // No focus restore here on purpose: the user clicked somewhere else, and
      // yanking focus back to the trigger would fight where they just went.
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape") close()
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("touchstart", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("touchstart", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  // Declaring role="menu" promises arrow-key navigation; a div of buttons that
  // only responds to Tab is a worse experience than not claiming the role.
  // Focus enters the menu on open and moves with Up/Down/Home/End.
  useEffect(() => {
    if (open) itemRefs.current[activeIndex]?.focus()
  }, [open, activeIndex])

  const onMenuKeyDown = (e: React.KeyboardEvent): void => {
    const last = items.length - 1
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActiveIndex((i) => (i >= last ? 0 : i + 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActiveIndex((i) => (i <= 0 ? last : i - 1))
    } else if (e.key === "Home") {
      e.preventDefault()
      setActiveIndex(0)
    } else if (e.key === "End") {
      e.preventDefault()
      setActiveIndex(last)
    } else if (e.key === "Tab") {
      close(false)
    }
  }

  if (items.length === 0 && !emptyText) return null

  return (
    <div ref={wrapRef} className={className}>
      <button
        {...triggerProps}
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        onClick={() => {
          setActiveIndex(0)
          setOpen((v) => !v)
        }}
        className={
          triggerClassName ??
          "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 text-gray-600 transition-colors duration-150 hover:bg-gray-50 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-independence-500 motion-reduce:transition-none dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800"
        }
      >
        <i aria-hidden="true" className={`fas ${icon}`} />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={menuLabel}
          onKeyDown={onMenuKeyDown}
          className={`menu-panel animate-menu-in absolute z-30 mt-1.5 min-w-56 ${
            align === "right"
              ? "right-0 origin-top-right"
              : "left-0 origin-top-left"
          }`}
        >
          {heading && (
            <div
              aria-hidden="true"
              className="px-2.5 py-1 text-xs text-gray-500"
            >
              {heading}
            </div>
          )}
          {items.length === 0 && (
            <p className="px-2.5 py-1.5 text-sm text-gray-600">{emptyText}</p>
          )}
          {items.map((item, idx) => {
            const dividerAbove =
              item.destructive && !items[idx - 1]?.destructive && idx > 0
            return (
              // Keyed by position: two actions can legitimately share a label
              // ("Delete"), and a duplicate key makes React reconcile the wrong
              // row.
              <React.Fragment key={idx}>
                {dividerAbove && <div role="separator" className="menu-sep" />}
                <button
                  type="button"
                  role="menuitem"
                  ref={(el) => {
                    itemRefs.current[idx] = el
                  }}
                  tabIndex={idx === activeIndex ? 0 : -1}
                  disabled={item.disabled}
                  title={item.title}
                  onFocus={() => setActiveIndex(idx)}
                  onClick={() => {
                    close()
                    item.onSelect()
                  }}
                  className={`menu-row motion-reduce:transition-none ${
                    item.destructive ? "menu-row--danger" : ""
                  }`}
                >
                  {item.icon && (
                    <i
                      aria-hidden="true"
                      className={`fas ${item.icon} menu-icon`}
                    />
                  )}
                  {item.label}
                </button>
              </React.Fragment>
            )
          })}
        </div>
      )}
    </div>
  )
}
