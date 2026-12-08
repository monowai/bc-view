import React, { useState } from "react"
import { fireEvent, render, screen } from "@testing-library/react"
import TabBar from "../TabBar"

const TABS = [
  { id: "month", label: "Month", icon: "fa-calendar-days" },
  { id: "statement", label: "Statement", icon: "fa-file-invoice" },
  { id: "history", label: "History", icon: "fa-chart-column" },
] as const

function Harness(): React.ReactElement {
  const [active, setActive] = useState<string>("month")
  return (
    <TabBar
      label="Monthly spend views"
      tabs={TABS}
      active={active}
      onChange={setActive}
    />
  )
}

describe("TabBar", () => {
  it("lists the tabs in the order given and selects the active one", () => {
    render(<Harness />)
    const tabs = screen.getAllByRole("tab")
    expect(tabs.map((t) => t.textContent)).toEqual([
      "Month",
      "Statement",
      "History",
    ])
    expect(tabs[0]).toHaveAttribute("aria-selected", "true")
    expect(tabs[0]).toHaveAttribute("tabindex", "0")
    expect(tabs[1]).toHaveAttribute("tabindex", "-1")
    expect(screen.getByRole("tablist")).toHaveAccessibleName(
      "Monthly spend views",
    )
  })

  it("selects a tab on click", () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole("tab", { name: "History" }))
    expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute(
      "aria-selected",
      "true",
    )
  })

  it("moves with the arrow keys, wrapping, and jumps with Home and End", () => {
    render(<Harness />)
    const tab = (name: string): HTMLElement => screen.getByRole("tab", { name })
    fireEvent.keyDown(tab("Month"), { key: "ArrowRight" })
    expect(tab("Statement")).toHaveAttribute("aria-selected", "true")
    expect(tab("Statement")).toHaveFocus()
    fireEvent.keyDown(tab("Statement"), { key: "End" })
    expect(tab("History")).toHaveAttribute("aria-selected", "true")
    fireEvent.keyDown(tab("History"), { key: "ArrowRight" })
    expect(tab("Month")).toHaveAttribute("aria-selected", "true")
    fireEvent.keyDown(tab("Month"), { key: "ArrowLeft" })
    expect(tab("History")).toHaveAttribute("aria-selected", "true")
    fireEvent.keyDown(tab("History"), { key: "Home" })
    expect(tab("Month")).toHaveAttribute("aria-selected", "true")
  })
})

describe("TabBar options", () => {
  function Rail({ initial = "you" }: { initial?: string }): React.ReactElement {
    const [active, setActive] = useState(initial)
    return (
      <TabBar
        label="Plan settings"
        orientation="vertical"
        idPrefix="setup"
        tabs={[
          { id: "you", label: "You", signal: "alert" },
          {
            id: "work",
            label: "Work",
            disabled: true,
            title: "Add a plan first",
          },
          { id: "assets", label: "Assets", count: 3 },
        ]}
        active={active}
        onChange={setActive}
      />
    )
  }

  it("stacks vertically, moving with the up and down arrows past disabled tabs", () => {
    render(<Rail />)
    expect(screen.getByRole("tablist")).toHaveAttribute(
      "aria-orientation",
      "vertical",
    )
    const you = screen.getByRole("tab", { name: /You/ })
    fireEvent.keyDown(you, { key: "ArrowDown" })
    expect(screen.getByRole("tab", { name: /Assets/ })).toHaveAttribute(
      "aria-selected",
      "true",
    )
    fireEvent.keyDown(screen.getByRole("tab", { name: /Assets/ }), {
      key: "ArrowUp",
    })
    expect(you).toHaveAttribute("aria-selected", "true")
  })

  it("disables a tab with its reason, and names the dot and count", () => {
    render(<Rail />)
    const work = screen.getByRole("tab", { name: "Work" })
    expect(work).toBeDisabled()
    expect(work).toHaveAttribute("title", "Add a plan first")
    expect(
      screen.getByRole("tab", { name: "You Needs your attention" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("tab", { name: "Assets 3" })).toBeInTheDocument()
  })

  it("ties each tab to its panel when given an id prefix", () => {
    render(<Rail />)
    const assets = screen.getByRole("tab", { name: /Assets/ })
    expect(assets).toHaveAttribute("id", "setup-tab-assets")
    expect(assets).toHaveAttribute("aria-controls", "setup-panel-assets")
  })
})
