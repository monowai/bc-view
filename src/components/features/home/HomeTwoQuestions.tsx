import React from "react"
import { INVEST_STRIP, type HomeView } from "@lib/home/homeState"
import HomeActionControl, { type HomeDialog } from "./HomeActionControl"
import { CapabilityLabel } from "./HomePanel"
import HomeWealthPanel from "./HomeWealthPanel"
import HomeIndependencePanel from "./HomeIndependencePanel"

type QuestionsView = Extract<HomeView, { kind: "questions" }>

/**
 * The home page once set up: what the user has and whether they can stop
 * working, each with what it needs from them, then a way into Invest. Each
 * panel loads its own answer, so neither waits for the other.
 */
export default function HomeTwoQuestions({
  view,
  greeting,
  onOpen,
}: {
  view: QuestionsView
  greeting: string
  onOpen: (dialog: HomeDialog) => void
}): React.ReactElement {
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight text-gray-900">
        {greeting}
      </h1>
      <div className="grid gap-6 md:grid-cols-2">
        <HomeWealthPanel items={view.items.wealth} onOpen={onOpen} />
        <HomeIndependencePanel
          items={view.items.independence}
          onOpen={onOpen}
        />
      </div>
      <section
        aria-labelledby="home-invest"
        className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border border-gray-200 bg-white px-5 py-4 sm:px-6"
      >
        <CapabilityLabel
          id="home-invest"
          name="Invest"
          icon="fa-balance-scale"
          label="text-invest-700"
          mark="text-invest-500"
        />
        <p className="min-w-0 flex-[1_1_18rem] text-sm text-gray-600">
          <strong className="font-semibold text-gray-900">
            {INVEST_STRIP.question}
          </strong>{" "}
          {INVEST_STRIP.text}
        </p>
        <HomeActionControl
          action={INVEST_STRIP.action}
          look="plain"
          onOpen={onOpen}
        />
      </section>
    </>
  )
}
