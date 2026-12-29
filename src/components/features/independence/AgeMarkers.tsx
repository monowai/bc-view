import React from "react"
import { ReferenceLine } from "recharts"
import { INDEPENDENCE } from "@lib/chartPalette"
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
const TOP_GAP = 8

/**
 * Dashed lines at ages, inside a Recharts chart whose age axis spans `domain`.
 * Each label is inside the plot, on the side of its line with the most room and
 * on a line of its own, so that on a phone none runs over another, the legend
 * or the axis figures.
 */
export default function AgeMarkers({
  markers,
  domain: [from, to],
}: {
  markers: AgeMarker[]
  domain: [number, number]
}): React.ReactElement {
  return (
    <>
      {markers.map(({ age, label, color }, index) => (
        <ReferenceLine
          key={`${age}-${label}`}
          x={age}
          stroke={color}
          strokeDasharray="4 4"
          strokeWidth={1.5}
          label={{
            value: label,
            position:
              age - from < to - age ? "insideTopLeft" : "insideTopRight",
            dy: TOP_GAP + index * LINE_HEIGHT,
            fill: color,
            fontSize: FONT_SIZE,
            fontWeight: 600,
            // A white edge, to stay readable over the drawn areas.
            stroke: "white",
            strokeWidth: 3,
            paintOrder: "stroke",
          }}
        />
      ))}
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
