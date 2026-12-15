import React from "react"
import Link from "next/link"
import {
  PANEL_LINKS,
  type HomeArea,
  type PanelNeeds,
} from "@lib/home/homeState"
import type { LegendEntry } from "@lib/home/twoQuestions"
import HomeActionControl, { FOCUS, type HomeDialog } from "./HomeActionControl"

/** The capability each panel belongs to: its name, hue and icon. */
const CAPABILITY: Record<
  HomeArea,
  { name: string; icon: string; label: string; mark: string }
> = {
  wealth: {
    name: "Wealth",
    icon: "fa-coins",
    label: "text-wealth-700",
    mark: "text-wealth-500",
  },
  independence: {
    name: "Independence",
    icon: "fa-umbrella-beach",
    label: "text-independence-800",
    mark: "text-independence-500",
  },
}

/** The small capital label that names a region by its capability. */
export function CapabilityLabel({
  id,
  name,
  icon,
  label,
  mark,
}: {
  id: string
  name: string
  icon: string
  label: string
  mark: string
}): React.ReactElement {
  return (
    <p
      id={id}
      className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${label}`}
    >
      <span aria-hidden="true" className={mark}>
        <i className={`fas ${icon}`}></i>
      </span>
      {name}
    </p>
  )
}

/** A one-line bar of proportions, and the same thing in words under it. */
export function ProportionLine({
  label,
  segments,
  legend,
  testId,
}: {
  label: string
  /** Each as wide as its `weight`, tinted by a class or a colour value. */
  segments: ({ weight: number } & ({ className: string } | { color: string }))[]
  legend: LegendEntry[]
  testId: string
}): React.ReactElement {
  return (
    <>
      <div
        role="img"
        aria-label={label}
        className="mt-5 flex h-2.5 gap-0.5 overflow-hidden rounded-full"
      >
        {segments.map((segment, i) => (
          <span
            key={i}
            className={`basis-0 ${"className" in segment ? segment.className : ""}`}
            style={{
              flexGrow: segment.weight,
              backgroundColor: "color" in segment ? segment.color : undefined,
            }}
          ></span>
        ))}
      </div>
      <p data-testid={testId} className="mt-2 text-xs text-gray-600">
        {legend.map((entry, i) => (
          <React.Fragment key={i}>
            {i > 0 && " · "}
            {entry.text}{" "}
            <span className="font-mono tabular-nums">{entry.figure}</span>
          </React.Fragment>
        ))}
      </p>
    </>
  )
}

/**
 * One question's panel: its answer (the children), what it needs from the
 * user, and the ways on from it.
 */
export default function HomePanel({
  area,
  needs,
  onOpen,
  children,
}: {
  area: HomeArea
  needs: PanelNeeds
  onOpen: (dialog: HomeDialog) => void
  children: React.ReactNode
}): React.ReactElement {
  const labelId = `home-${area}`
  return (
    <section
      aria-labelledby={labelId}
      className="flex min-w-0 flex-col rounded-lg border border-gray-200 bg-white"
    >
      <div className="px-5 pb-5 pt-5 sm:px-6 sm:pt-6">
        <CapabilityLabel id={labelId} {...CAPABILITY[area]} />
        {children}
      </div>
      {needs.items.map((item) => (
        <div
          key={item.id}
          className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-gray-200 bg-warning-bg px-5 py-4 sm:px-6"
        >
          <div className="min-w-0 flex-[1_1_14rem] text-sm">
            <p className="font-semibold text-gray-900">{item.title}</p>
            <p className="text-gray-700">{item.text}</p>
          </div>
          <HomeActionControl
            action={item.action}
            look={item.action.primary ? "primary" : "secondary"}
            onOpen={onOpen}
          />
        </div>
      ))}
      {needs.quiet && (
        <p className="border-t border-gray-200 px-5 py-3 text-sm text-gray-600 sm:px-6">
          {needs.quiet}
        </p>
      )}
      <ul className="mt-auto border-t border-gray-200 px-5 pb-2 sm:px-6">
        {PANEL_LINKS[area].map((link) => (
          <li
            key={link.label}
            className="border-b border-gray-200 last:border-b-0"
          >
            <Link
              href={link.href}
              className={`flex flex-wrap justify-between gap-x-3 rounded py-3 text-sm text-blue-700 hover:text-blue-800 hover:underline ${FOCUS}`}
            >
              <span>{link.label}</span>
              <span className="text-gray-600">{link.hint}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
