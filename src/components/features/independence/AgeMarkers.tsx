import React from "react"
import { ReferenceLine } from "recharts"
import { GRAY, INDEPENDENCE } from "@lib/chartPalette"
import {
  type PropertyProjection,
  propertySaleLabel,
  propertySales,
} from "@lib/independence/propertySales"

/** An age worth pointing out on an age axis. */
export interface AgeMarker {
  age: number
  label: string
  color: string
}

const FONT_SIZE = 11
const LINE_HEIGHT = 14
/** Keeps the first label clear of the money axis's top figure. */
const TOP_GAP = 6
/** A long label on two lines, so that it fits on a phone. */
const linesOf = (label: string): string[] =>
  label.replaceAll(", ", ",\n").split("\n")

/**
 * A label as those lines. Recharts would wrap it by a width, but measures it
 * before the page's font has loaded, and so breaks it too early.
 */
const MarkerLabel: React.FC<{
  lines: string[]
  color: string
  textAnchor: "start" | "end"
  /** Where the label goes, as Recharts works it out. */
  x?: number
  y?: number
  dy: number
}> = ({ lines, color, textAnchor, x, y = 0, dy }) => (
  <text
    x={x}
    y={y + dy}
    textAnchor={textAnchor}
    fill={color}
    fontSize={FONT_SIZE}
    fontWeight={600}
    // A white edge, to stay readable over the drawn areas.
    stroke="white"
    strokeWidth={3}
    paintOrder="stroke"
  >
    {lines.map((line, index) => (
      <tspan key={line} x={x} dy={index === 0 ? FONT_SIZE : LINE_HEIGHT}>
        {line}
      </tspan>
    ))}
  </text>
)

/**
 * Dashed lines at ages, inside a Recharts chart whose age axis spans `domain`.
 * Each label is inside the plot, on the side of its line with the most room and
 * on a line of its own, so that on a phone none runs over another, the legend
 * or the axis figures.
 */
export default function AgeMarkers({
  markers,
  crossingAge,
  domain: [from, to],
}: {
  markers: AgeMarker[]
  /** The age the balance reaches the target, named above the others. */
  crossingAge?: number | null
  domain: [number, number]
}): React.ReactElement {
  const all = crossingAge
    ? [
        {
          age: crossingAge,
          label: `Age ${crossingAge}`,
          color: GRAY[500],
        },
        ...markers,
      ]
    : markers
  const linesAbove = (index: number): number =>
    all.slice(0, index).flatMap(({ label }) => linesOf(label)).length
  return (
    <>
      {all.map(({ age, label, color }, index) => {
        const isRight = age - from < to - age
        return (
          <ReferenceLine
            key={`${age}-${label}`}
            x={age}
            stroke={color}
            strokeDasharray="4 4"
            strokeWidth={1.5}
            label={{
              value: label,
              position: isRight ? "insideTopLeft" : "insideTopRight",
              content: (
                <MarkerLabel
                  lines={linesOf(label)}
                  color={color}
                  textAnchor={isRight ? "start" : "end"}
                  dy={TOP_GAP + linesAbove(index) * LINE_HEIGHT}
                />
              ),
            }}
          />
        )
      })}
    </>
  )
}

/** The years a projection sells property in. */
export const saleMarkers = (projection: PropertyProjection): AgeMarker[] =>
  propertySales(projection).map((sale) => ({
    age: sale.age,
    label: propertySaleLabel(sale),
    color: INDEPENDENCE[700],
  }))
