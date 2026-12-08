import React, { useRef } from "react"

export interface TabItem<T extends string> {
  id: T
  label: string
  /** A Font Awesome solid icon name, such as `fa-calendar-days`. */
  icon?: string
  /** Shown beside the label, as in "Inactive 3"; leave it out to show none. */
  count?: number
  /** A dot that asks for attention: `alert` red, `warn` amber. */
  signal?: "alert" | "warn"
  /** What the dot means, read to a screen reader. */
  signalLabel?: string
  disabled?: boolean
  /** Says why, when the tab is disabled. */
  title?: string
}

const SIGNAL_CLS = { alert: "bg-red-600", warn: "bg-amber-400" } as const

const tabCls = (
  selected: boolean,
  disabled: boolean,
  size: "md" | "sm",
  vertical: boolean,
  fill: boolean,
): string =>
  [
    "inline-flex items-center gap-2 whitespace-nowrap rounded font-medium transition-colors duration-150 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
    size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
    vertical ? "w-full lg:justify-start" : "",
    fill ? "flex-1 justify-center" : "",
    disabled
      ? "cursor-not-allowed text-gray-400 dark:text-gray-600"
      : selected
        ? "bg-white text-gray-900 shadow-sm dark:bg-gray-900 dark:text-gray-100"
        : "text-gray-600 hover:bg-gray-200/70 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700/60 dark:hover:text-gray-100",
  ]
    .filter(Boolean)
    .join(" ")

/**
 * The views of one surface as a segmented control: a gray track whose selected
 * tab is a raised white segment. Horizontal by default; `vertical` stacks it as a
 * side rail from `lg` up and lays it in a scrolling row below. Follows the ARIA
 * tabs pattern: one tab in the Tab order, the arrow keys move between enabled
 * tabs (wrapping) and select as they go, Home and End jump to the ends. With
 * [idPrefix], tab `x` is `<idPrefix>-tab-x` and controls `<idPrefix>-panel-x`.
 */
export default function TabBar<T extends string>({
  tabs,
  active,
  onChange,
  label,
  orientation = "horizontal",
  idPrefix,
  fill = false,
  size = "md",
}: {
  tabs: readonly TabItem<T>[]
  active: T
  onChange: (id: T) => void
  /** Names the tab list for a screen reader. */
  label: string
  orientation?: "horizontal" | "vertical"
  idPrefix?: string
  /** Stretch the track to its container, tabs sharing the width. */
  fill?: boolean
  size?: "md" | "sm"
}): React.ReactElement {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const vertical = orientation === "vertical"
  const enabled = tabs.flatMap((t, i) => (t.disabled ? [] : [i]))

  const select = (index: number): void => {
    onChange(tabs[index].id)
    refs.current[index]?.focus()
  }

  const onKeyDown = (e: React.KeyboardEvent, index: number): void => {
    const at = enabled.indexOf(index)
    const step = (by: number): number =>
      enabled[(at + by + enabled.length) % enabled.length]
    const target: number | undefined = {
      ArrowRight: step(1),
      ArrowDown: step(1),
      ArrowLeft: step(-1),
      ArrowUp: step(-1),
      Home: enabled[0],
      End: enabled[enabled.length - 1],
    }[e.key]
    if (target === undefined || at === -1) return
    e.preventDefault()
    select(target)
  }

  const track = [
    "gap-1 rounded-md bg-gray-100 p-1 dark:bg-gray-800",
    vertical
      ? "flex overflow-x-auto lg:flex-col lg:overflow-visible"
      : fill
        ? "flex w-full"
        : "inline-flex max-w-full overflow-x-auto",
  ].join(" ")

  return (
    <div
      role="tablist"
      aria-label={label}
      aria-orientation={vertical ? "vertical" : undefined}
      className={track}
    >
      {tabs.map((t, i) => {
        const selected = t.id === active
        const disabled = t.disabled === true
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el
            }}
            id={idPrefix && `${idPrefix}-tab-${t.id}`}
            aria-controls={idPrefix && `${idPrefix}-panel-${t.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={disabled}
            title={t.title}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={tabCls(selected, disabled, size, vertical, fill)}
          >
            {t.icon && (
              // FontAwesome's own display beats a utility on the <i>; the wrapper
              // carries it. A horizontal row drops icons below sm to fit a phone.
              <span
                aria-hidden="true"
                className={
                  vertical
                    ? "inline-flex w-4 justify-center"
                    : "hidden sm:inline-flex"
                }
              >
                <i className={`fas ${t.icon} text-xs`} />
              </span>
            )}
            <span className={vertical ? "lg:flex-1 lg:text-left" : undefined}>
              {t.label}
            </span>
            {t.count !== undefined && (
              <span
                className={`rounded-full px-1.5 font-mono text-xs tabular-nums ${selected ? "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300" : "bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300"}`}
              >
                {t.count}
              </span>
            )}
            {t.signal && (
              <span
                className={`inline-block h-2 w-2 shrink-0 rounded-full ${SIGNAL_CLS[t.signal]}`}
              >
                <span className="sr-only">
                  {t.signalLabel ?? "Needs your attention"}
                </span>
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
