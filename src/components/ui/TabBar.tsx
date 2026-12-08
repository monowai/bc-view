import React, { useRef } from "react"

export interface TabItem<T extends string> {
  id: T
  label: string
  /** A Font Awesome solid icon name, such as `fa-calendar-days`. */
  icon?: string
}

const TAB =
  "inline-flex items-center gap-2 rounded px-3 py-1.5 text-sm font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
const ACTIVE = `${TAB} bg-white text-gray-900 shadow-sm`
const INACTIVE = `${TAB} text-gray-600 hover:bg-gray-200/70 hover:text-gray-900`

/**
 * The views of one surface as a segmented control: a gray track whose selected
 * tab is a raised white segment. Follows the ARIA tabs pattern: one tab in the
 * Tab order, the arrow keys move between tabs (wrapping) and select as they go,
 * Home and End jump to the ends.
 */
export default function TabBar<T extends string>({
  tabs,
  active,
  onChange,
  label,
}: {
  tabs: readonly TabItem<T>[]
  active: T
  onChange: (id: T) => void
  /** Names the tab list for a screen reader. */
  label: string
}): React.ReactElement {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  const select = (index: number): void => {
    const next = (index + tabs.length) % tabs.length
    onChange(tabs[next].id)
    refs.current[next]?.focus()
  }

  const onKeyDown = (e: React.KeyboardEvent, index: number): void => {
    const target = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: tabs.length - 1,
    }[e.key]
    if (target === undefined) return
    e.preventDefault()
    select(target)
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex gap-1 rounded-md bg-gray-100 p-1"
    >
      {tabs.map((t, i) => {
        const selected = t.id === active
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={selected ? ACTIVE : INACTIVE}
          >
            {t.icon && (
              <i aria-hidden="true" className={`fas ${t.icon} text-xs`} />
            )}
            {t.label}
          </button>
        )
      })}
    </div>
  )
}
