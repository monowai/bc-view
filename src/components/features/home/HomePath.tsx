import React from "react"
import type { HomeStep, HomeView, StepStatus } from "@lib/home/homeState"
import HomeActionControl, { type HomeDialog } from "./HomeActionControl"

type PathView = Extract<HomeView, { kind: "path" }>

const SEGMENT: Record<StepStatus, string> = {
  done: "bg-gray-900",
  current: "bg-blue-600",
  next: "bg-gray-300",
}

const BADGE =
  "flex h-7 w-7 flex-none items-center justify-center rounded-full text-sm"

/** A step that is done, or yet to come: one line. */
function StepRow({
  step,
  onOpen,
}: {
  step: HomeStep
  onOpen: (dialog: HomeDialog) => void
}): React.ReactElement {
  const done = step.status === "done"
  return (
    <li
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-5 py-4 ${
        done
          ? "border-gray-200 bg-white"
          : "border-dashed border-gray-300 bg-gray-50"
      }`}
    >
      {done ? (
        <span aria-hidden="true" className={`${BADGE} bg-gray-900 text-white`}>
          <i className="fas fa-check text-xs"></i>
        </span>
      ) : (
        <span
          aria-hidden="true"
          className={`${BADGE} border border-gray-400 font-mono tabular-nums text-gray-700`}
        >
          {step.number}
        </span>
      )}
      <div className="min-w-0 flex-[1_1_20rem]">
        <h2
          className={`text-base font-semibold ${done ? "text-gray-900" : "text-gray-700"}`}
        >
          {step.number}. {step.title}{" "}
          <span className="font-normal text-gray-600">· {step.status}</span>
        </h2>
        <p className="text-sm text-gray-600">{step.text}</p>
      </div>
      {step.actions.map((action) => (
        <HomeActionControl
          key={action.label}
          action={action}
          look="plain"
          onOpen={onOpen}
        />
      ))}
    </li>
  )
}

/** The step the user is on: what it is, what is left of it, and what to do. */
function CurrentStep({
  step,
  onOpen,
}: {
  step: HomeStep
  onOpen: (dialog: HomeDialog) => void
}): React.ReactElement {
  return (
    <li className="flex flex-wrap gap-x-8 gap-y-5 rounded-lg border border-blue-600 bg-white p-5 sm:p-6">
      <div className="flex min-w-0 flex-[999_1_24rem] gap-4">
        <span
          aria-hidden="true"
          className={`${BADGE} bg-blue-600 font-mono tabular-nums text-white`}
        >
          {step.number}
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
            Your next step
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-gray-900">
            {step.title}
          </h2>
          <p className="mt-2 max-w-prose text-sm text-gray-700">{step.text}</p>
          {step.parts.length > 0 && (
            <ul
              aria-label="Parts of this step"
              className="mt-4 flex flex-col gap-2 text-sm"
            >
              {step.parts.map((part) => (
                <li
                  key={part.label}
                  className={`flex items-center gap-2.5 ${part.done ? "text-gray-600" : "font-semibold text-gray-900"}`}
                >
                  <span aria-hidden="true" className="w-4 text-center">
                    <i
                      className={
                        part.done ? "fas fa-check" : "far fa-circle text-xs"
                      }
                    ></i>
                  </span>
                  <span>
                    <span className="sr-only">
                      {part.done ? "Done: " : "To do: "}
                    </span>
                    {part.label}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
            {step.actions.map((action) => (
              <HomeActionControl
                key={action.label}
                action={action}
                look={action.primary ? "primary" : "plain"}
                onOpen={onOpen}
              />
            ))}
          </div>
        </div>
      </div>
      {step.outcome && (
        <div className="min-w-0 flex-[1_1_16rem] self-start rounded-lg bg-gray-100 p-4">
          <h3 className="text-sm font-semibold text-gray-900">
            What this step gives you
          </h3>
          <p className="mt-1 text-sm text-gray-700">{step.outcome}</p>
        </div>
      )}
    </li>
  )
}

/** The four steps of setting up, the current one opened. */
export default function HomePath({
  view,
  greeting,
  onOpen,
}: {
  view: PathView
  greeting: string
  onOpen: (dialog: HomeDialog) => void
}): React.ReactElement {
  return (
    <>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="flex-[1_1_26rem]">
          <p className="text-sm text-gray-600">{greeting}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-gray-900">
            {view.heading}
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            Each step makes the answer at the end more trustworthy. You can
            leave and come back at any point.
          </p>
        </div>
        <div
          role="img"
          aria-label={view.progressLabel}
          className="flex flex-[0_1_17.5rem] gap-1"
        >
          {view.steps.map((step) => (
            <span
              key={step.number}
              className={`h-2 flex-1 rounded-full ${SEGMENT[step.status]}`}
            ></span>
          ))}
        </div>
      </div>
      <ol aria-label="Your path" className="flex flex-col gap-3">
        {view.steps.map((step) =>
          step.status === "current" ? (
            <CurrentStep key={step.number} step={step} onOpen={onOpen} />
          ) : (
            <StepRow key={step.number} step={step} onOpen={onOpen} />
          ),
        )}
      </ol>
      <p className="border-t border-gray-300 pt-4 text-sm text-gray-600">
        Once steps 1 to 3 are done, this page becomes your check-in: what to
        record, and what needs you.
      </p>
    </>
  )
}
