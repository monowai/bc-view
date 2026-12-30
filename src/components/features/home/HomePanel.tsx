import React from "react"
import Link from "next/link"
import Spinner from "@components/ui/Spinner"
import {
  NOTHING_NEEDED,
  PANEL_LINKS,
  type HomeArea,
  type PanelItem,
} from "@lib/home/homeState"
import type { ProportionBar } from "@lib/home/twoQuestions"
import HomeActionControl, { FOCUS, type HomeDialog } from "./HomeActionControl"

/** A capability a region of the page belongs to: its name, hue and icon. */
const CAPABILITY: Record<
  HomeArea | "invest",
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
  invest: {
    name: "Invest",
    icon: "fa-balance-scale",
    label: "text-invest-700",
    mark: "text-invest-500",
  },
}

/** The small capital label that names a region by its capability. */
export function CapabilityLabel({
  id,
  capability,
}: {
  id: string
  capability: keyof typeof CAPABILITY
}): React.ReactElement {
  const { name, icon, label, mark } = CAPABILITY[capability]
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
  bar: { label, segments, legend },
  shades,
  testId,
}: {
  bar: ProportionBar
  /** Classes that tint the segments in turn, for a bar without colours. */
  shades?: readonly string[]
  testId: string
}): React.ReactElement {
  const shadeOf = (i: number): string =>
    shades ? shades[i % shades.length] : ""
  return (
    // Pushed to the foot of the answer, so the bars of two panels line up.
    <div className="mt-auto pt-5">
      <div
        role="img"
        aria-label={label}
        className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
      >
        {segments.map((segment, i) => (
          <span
            key={i}
            className={`basis-0 ${shadeOf(i)}`}
            style={{
              flexGrow: segment.weight,
              backgroundColor: segment.color,
            }}
          ></span>
        ))}
      </div>
      <ul
        data-testid={testId}
        className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600"
      >
        {legend.map((entry, i) => (
          <li key={i} className="flex items-center gap-1.5">
            {/* The segment's own colour, so each name is tied to its part. */}
            <span
              aria-hidden="true"
              className={`h-2 w-2 flex-none rounded-full ${shadeOf(i)}`}
              style={{ backgroundColor: segments[i]?.color }}
            ></span>
            <span>
              {entry.text}{" "}
              <span className="font-mono tabular-nums">{entry.figure}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The question a panel answers. */
export function PanelQuestion({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement {
  return (
    <h2 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
      {children}
    </h2>
  )
}

/** Said while a panel's answer is on its way. */
export function PanelLoading({ label }: { label: string }): React.ReactElement {
  return (
    <p role="status" className="mt-3 text-sm text-gray-600">
      <Spinner label={label} />
    </p>
  )
}

/** Said when a panel's answer will not arrive. */
export function PanelUnavailable({
  message,
}: {
  message: React.ReactNode
}): React.ReactElement {
  return <p className="mt-3 text-sm text-gray-700">{message}</p>
}

/**
 * One question's panel: its answer (the children), what it needs from the
 * user, and the ways on from it. The first thing it needs has the panel's one
 * primary button.
 */
export default function HomePanel({
  area,
  items,
  onOpen,
  children,
}: {
  area: HomeArea
  items: PanelItem[]
  onOpen: (dialog: HomeDialog) => void
  children: React.ReactNode
}): React.ReactElement {
  const labelId = `home-${area}`
  return (
    <section
      aria-labelledby={labelId}
      className="flex min-w-0 flex-col rounded-lg border border-gray-200 bg-white"
    >
      <div className="flex flex-1 flex-col px-5 pb-5 pt-5 sm:px-6 sm:pt-6">
        <CapabilityLabel id={labelId} capability={area} />
        {children}
      </div>
      {items.map((item, i) => (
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
            look={i === 0 ? "primary" : "secondary"}
            onOpen={onOpen}
          />
          {item.secondary && (
            <HomeActionControl
              action={item.secondary}
              look="plain"
              onOpen={onOpen}
            />
          )}
        </div>
      ))}
      {items.length === 0 && (
        <p className="border-t border-gray-200 px-5 py-3 text-sm text-gray-600 sm:px-6">
          {NOTHING_NEEDED}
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
              className={`group flex flex-col gap-x-3 rounded py-3 text-sm text-blue-700 hover:text-blue-800 lg:flex-row lg:justify-between ${FOCUS}`}
            >
              <span className="font-medium group-hover:underline group-focus-visible:underline">
                {link.label}
              </span>
              <span className="text-gray-600">{link.hint}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
