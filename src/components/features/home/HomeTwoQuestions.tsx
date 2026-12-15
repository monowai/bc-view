import React from "react"
import Link from "next/link"
import { INVEST_STRIP, type HomeView } from "@lib/home/homeState"
import { FOCUS, type HomeDialog } from "./HomeActionControl"
import { CapabilityLabel } from "./HomePanel"
import HomeWealthPanel from "./HomeWealthPanel"
import HomeIndependencePanel from "./HomeIndependencePanel"

type TodayView = Extract<HomeView, { kind: "today" }>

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
  view: TodayView
  greeting: string
  onOpen: (dialog: HomeDialog) => void
}): React.ReactElement {
  return (
    <>
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-gray-900">
          {greeting}
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Two questions, and what each one needs from you.
        </p>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <HomeWealthPanel needs={view.needs.wealth} onOpen={onOpen} />
        <HomeIndependencePanel
          needs={view.needs.independence}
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
        <Link
          href={INVEST_STRIP.action.href}
          className={`rounded py-2.5 text-sm font-semibold text-blue-700 hover:text-blue-800 hover:underline ${FOCUS}`}
        >
          {INVEST_STRIP.action.label}
        </Link>
      </section>
    </>
  )
}
