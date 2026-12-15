import React from "react"
import {
  SOMETHING_ELSE,
  WHERE_YOU_STAND,
  type HomeView,
} from "@lib/home/homeState"
import HomeActionControl, { type HomeDialog } from "./HomeActionControl"

type TodayView = Extract<HomeView, { kind: "today" }>

const BADGE =
  "flex h-7 w-7 flex-none items-center justify-center rounded-full font-mono text-sm tabular-nums"

/** What needs the user today, where they stand, and everything else by intent. */
export default function HomeToday({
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
        <p className="text-sm text-gray-600">{greeting}</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-gray-900">
          {view.heading}
        </h1>
      </div>
      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_32rem] flex-col gap-6">
          {view.items.length > 0 && (
            <ol
              aria-label="What needs you"
              className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white"
            >
              {view.items.map((item, i) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-3 p-5"
                >
                  <span
                    aria-hidden="true"
                    className={`${BADGE} ${
                      item.action.primary
                        ? "bg-gray-900 text-white"
                        : "border border-gray-400 text-gray-700"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-[1_1_18rem]">
                    <h2 className="text-lg font-semibold leading-snug text-gray-900">
                      {item.title}
                    </h2>
                    <p className="mt-0.5 text-sm text-gray-600">{item.text}</p>
                  </div>
                  <HomeActionControl
                    action={item.action}
                    look={item.action.primary ? "primary" : "secondary"}
                    onOpen={onOpen}
                  />
                </li>
              ))}
            </ol>
          )}
          <section
            aria-labelledby="home-standing"
            className="flex flex-col gap-3"
          >
            <h2
              id="home-standing"
              className="text-xs font-semibold uppercase tracking-wider text-gray-600"
            >
              Where you stand
            </h2>
            <ul className="flex flex-wrap gap-x-8 rounded-lg border border-gray-200 bg-white px-5 py-2.5">
              {WHERE_YOU_STAND.map((link) => (
                <li key={link.label}>
                  <HomeActionControl
                    action={link}
                    look="plain"
                    onOpen={onOpen}
                  />
                </li>
              ))}
            </ul>
          </section>
        </div>
        <section
          aria-labelledby="home-something-else"
          className="flex min-w-0 flex-[1_1_17.5rem] flex-col gap-5"
        >
          <div>
            <h2
              id="home-something-else"
              className="text-lg font-semibold text-gray-900"
            >
              Something else?
            </h2>
            <p className="text-sm text-gray-600">
              Everything the menus hold, by what you want to do.
            </p>
          </div>
          {SOMETHING_ELSE.map((group) => (
            <div key={group.title}>
              <h3 className="border-b border-gray-300 pb-1 text-sm font-semibold text-gray-900">
                {group.title}
              </h3>
              <ul>
                {group.links.map((link) => (
                  <li key={link.label}>
                    <HomeActionControl
                      action={link}
                      look="row"
                      onOpen={onOpen}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      </div>
    </>
  )
}
