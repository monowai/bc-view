import React from "react"
import { render, screen } from "@testing-library/react"
import AgeMarkers, { type AgeMarker, saleMarkers } from "../AgeMarkers"

jest.mock("recharts", () => ({
  ReferenceLine: ({
    x,
    label,
  }: {
    x: number
    label: { value: string; position: string; dy: number }
  }): React.ReactElement => (
    <div data-testid="marker" data-side={label.position} data-dy={label.dy}>
      {`${x}: ${label.value}`}
    </div>
  ),
}))

const marker = (age: number, label: string): AgeMarker => ({
  age,
  label,
  color: "#000",
})

const drawn = (markers: AgeMarker[]): HTMLElement[] => {
  render(<AgeMarkers markers={markers} domain={[60, 90]} />)
  return screen.getAllByTestId("marker")
}

describe("AgeMarkers", () => {
  it("writes each label on the side of its line that has the room", () => {
    const [early, late] = drawn([marker(62, "Early"), marker(85, "Late")])
    expect(early).toHaveTextContent("62: Early")
    expect(early).toHaveAttribute("data-side", "insideTopLeft")
    expect(late).toHaveAttribute("data-side", "insideTopRight")
  })

  it("gives each label a line of its own, so none lies over another", () => {
    const rows = drawn([marker(68, "A"), marker(68, "B"), marker(70, "C")]).map(
      (element) => Number(element.dataset.dy),
    )
    expect(rows[1] - rows[0]).toBeGreaterThanOrEqual(12)
    expect(rows[2] - rows[1]).toBeGreaterThanOrEqual(12)
  })
})

describe("a label too long for one line on a phone", () => {
  it("wraps, and the label under it starts below both its lines", () => {
    const [first, second, third] = drawn([
      marker(68, "Home sold at 68, as planned"),
      marker(70, "B"),
      marker(71, "C"),
    ]).map((element) => Number(element.dataset.dy))
    expect(second - first).toBe(2 * (third - second))
  })
})

describe("saleMarkers", () => {
  it("marks each sale of property with the age and the reason", () => {
    const markers = saleMarkers({
      yearlyProjections: [
        { age: 68, propertySales: [{ reason: "PLANNED" }] },
        { age: 74, propertySales: [{ reason: "OUT_OF_MONEY" }] },
      ] as never,
    })
    expect(markers.map(({ age, label }) => [age, label])).toEqual([
      [68, "Home sold at 68, as planned"],
      [74, "Home sold at 74"],
    ])
  })
})
