import React, { useState } from "react"
import {
  Control,
  useWatch,
  useFieldArray,
  UseFormSetValue,
} from "react-hook-form"
import { WizardFormData, LifeEvent } from "types/independence"
import { StepHeader } from "../form"
import QuickScenarios from "./QuickScenarios"
import MathInput from "@components/ui/MathInput"
import { roundOrUndefined } from "@lib/formatters"
import AssetDisposalsList from "./AssetDisposalsList"

interface LifeEventsStepProps {
  control: Control<WizardFormData>
  setValue: UseFormSetValue<WizardFormData>
  isEditMode?: boolean
}

export default function LifeEventsStep({
  control,
  setValue,
  isEditMode,
}: LifeEventsStepProps): React.ReactElement {
  const lifeEvents = useWatch({ control, name: "lifeEvents" }) || []

  const { fields, append, remove } = useFieldArray({
    control,
    name: "lifeEvents",
  })

  const { append: appendDisposal } = useFieldArray({
    control,
    name: "assetDisposals",
  })

  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  // The row whose age field is blank right now. Its stored age is kept, and
  // comes back when the field loses focus.
  const [blankAgeRow, setBlankAgeRow] = useState<number | null>(null)
  const [newEvent, setNewEvent] = useState<Partial<LifeEvent>>({
    age: 70,
    amount: 0,
    description: "",
    eventType: "income",
    assetType: "liquid",
  })

  const addLifeEvent = (): void => {
    if (!newEvent.age || !newEvent.amount || !newEvent.description) return

    const event: LifeEvent = {
      id: Date.now().toString(),
      age: newEvent.age,
      amount: newEvent.amount,
      description: newEvent.description,
      eventType: newEvent.eventType || "income",
      assetType: newEvent.assetType || "liquid",
    }
    append(event)
    setNewEvent({
      age: 70,
      amount: 0,
      description: "",
      eventType: "income",
      assetType: "liquid",
    })
  }

  return (
    <div className="space-y-4">
      <StepHeader
        title="Life Events"
        description="Add one-off income or expenses at specific ages. These are significant financial events like inheritance, property sale, or major purchases."
      />

      {(!isEditMode || lifeEvents.length === 0) && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-3 flex items-start">
          <i className="fas fa-check-circle text-green-700 mt-0.5 mr-2"></i>
          <p className="text-sm text-green-700">
            Life events are optional — click Save Plan to finish.
          </p>
        </div>
      )}

      <QuickScenarios
        appendDisposals={(disposals) =>
          disposals.forEach((d) => appendDisposal(d))
        }
      />

      <AssetDisposalsList control={control} setValue={setValue} />

      {/* Add new event form */}
      <div className="bg-gray-50 rounded-lg p-4 space-y-4">
        <h3 className="text-sm font-medium text-gray-700">Add Event</h3>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Age
            </label>
            <MathInput
              value={newEvent.age}
              onChange={(v) =>
                setNewEvent({ ...newEvent, age: roundOrUndefined(v) })
              }
              min={18}
              max={120}
              placeholder="70"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
            />
            {!newEvent.age && <AgeRequired />}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Amount
            </label>
            <div className="relative">
              <span className="absolute left-3 top-2.5 text-gray-500">$</span>
              <MathInput
                value={newEvent.amount || ""}
                onChange={(v) => setNewEvent({ ...newEvent, amount: v })}
                min={0}
                placeholder="e.g. 100k or 1.5m"
                className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
              />
            </div>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Description
          </label>
          <input
            type="text"
            value={newEvent.description || ""}
            onChange={(e) =>
              setNewEvent({ ...newEvent, description: e.target.value })
            }
            placeholder="e.g., Inheritance, Property sale, Car purchase"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-independence-500 focus:border-independence-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setNewEvent({ ...newEvent, eventType: "income" })}
              className={`px-4 py-2 rounded-lg text-sm font-medium ${
                newEvent.eventType === "income"
                  ? "bg-green-600 text-white"
                  : "bg-gray-200 text-gray-700 hover:bg-gray-300"
              }`}
            >
              <i className="fas fa-plus-circle mr-2"></i>
              Income
            </button>
            <button
              type="button"
              onClick={() => setNewEvent({ ...newEvent, eventType: "expense" })}
              className={`px-4 py-2 rounded-lg text-sm font-medium ${
                newEvent.eventType === "expense"
                  ? "bg-red-600 text-white"
                  : "bg-gray-200 text-gray-700 hover:bg-gray-300"
              }`}
            >
              <i className="fas fa-minus-circle mr-2"></i>
              Expense
            </button>
          </div>
          <div
            className="flex gap-2"
            title="Which asset pool this cashflow affects"
          >
            <button
              type="button"
              onClick={() => setNewEvent({ ...newEvent, assetType: "liquid" })}
              className={`px-3 py-2 rounded-lg text-sm font-medium ${
                (newEvent.assetType ?? "liquid") === "liquid"
                  ? "bg-blue-600 text-white"
                  : "bg-gray-200 text-gray-700 hover:bg-gray-300"
              }`}
            >
              <i className="fas fa-tint mr-2"></i>
              Liquid
            </button>
            <button
              type="button"
              onClick={() =>
                setNewEvent({ ...newEvent, assetType: "illiquid" })
              }
              className={`px-3 py-2 rounded-lg text-sm font-medium ${
                newEvent.assetType === "illiquid"
                  ? "bg-amber-600 text-white"
                  : "bg-gray-200 text-gray-700 hover:bg-gray-300"
              }`}
            >
              <i className="fas fa-home mr-2"></i>
              Illiquid
            </button>
          </div>
          <button
            type="button"
            onClick={addLifeEvent}
            disabled={
              !newEvent.age || !newEvent.amount || !newEvent.description
            }
            className="ml-auto px-4 py-2 bg-independence-500 text-white rounded-lg text-sm font-medium hover:bg-independence-600 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Add Event
          </button>
        </div>
      </div>

      {/* Event list */}
      {fields.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-gray-700">
            Planned Events ({fields.length})
          </h3>
          {fields
            .sort((a, b) => (a as LifeEvent).age - (b as LifeEvent).age)
            .map((field, index) => {
              const event = lifeEvents[index] as LifeEvent
              if (!event) return null
              const isEditing = editingIndex === index
              return (
                <div
                  key={field.id}
                  className={`p-3 rounded-lg ${
                    event.eventType === "income"
                      ? "bg-green-50 border border-green-200"
                      : "bg-red-50 border border-red-200"
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">
                            Age
                          </label>
                          <div onBlur={() => setBlankAgeRow(null)}>
                            <MathInput
                              value={event.age}
                              onChange={(v) => {
                                setBlankAgeRow(v === undefined ? index : null)
                                if (v !== undefined)
                                  setValue(
                                    `lifeEvents.${index}.age`,
                                    Math.round(v),
                                  )
                              }}
                              min={18}
                              max={120}
                              className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-independence-500"
                            />
                          </div>
                          {blankAgeRow === index && <AgeRequired />}
                        </div>
                        <div>
                          <label className="block text-xs text-gray-500 mb-1">
                            Amount
                          </label>
                          <MathInput
                            value={event.amount}
                            onChange={(v) =>
                              setValue(`lifeEvents.${index}.amount`, v)
                            }
                            emptyAs={0}
                            min={0}
                            placeholder="e.g. 100k or 1.5m"
                            className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-independence-500"
                          />
                        </div>
                      </div>
                      <input
                        type="text"
                        value={event.description}
                        onChange={(e) =>
                          setValue(
                            `lifeEvents.${index}.description`,
                            e.target.value,
                          )
                        }
                        className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-independence-500"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setValue(
                                `lifeEvents.${index}.eventType`,
                                "income",
                              )
                            }
                            className={`px-3 py-1 rounded text-xs font-medium ${
                              event.eventType === "income"
                                ? "bg-green-600 text-white"
                                : "bg-gray-200 text-gray-700"
                            }`}
                          >
                            Income
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setValue(
                                `lifeEvents.${index}.eventType`,
                                "expense",
                              )
                            }
                            className={`px-3 py-1 rounded text-xs font-medium ${
                              event.eventType === "expense"
                                ? "bg-red-600 text-white"
                                : "bg-gray-200 text-gray-700"
                            }`}
                          >
                            Expense
                          </button>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setValue(
                                `lifeEvents.${index}.assetType`,
                                "liquid",
                              )
                            }
                            className={`px-3 py-1 rounded text-xs font-medium ${
                              (event.assetType ?? "liquid") === "liquid"
                                ? "bg-blue-600 text-white"
                                : "bg-gray-200 text-gray-700"
                            }`}
                          >
                            Liquid
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setValue(
                                `lifeEvents.${index}.assetType`,
                                "illiquid",
                              )
                            }
                            className={`px-3 py-1 rounded text-xs font-medium ${
                              event.assetType === "illiquid"
                                ? "bg-amber-600 text-white"
                                : "bg-gray-200 text-gray-700"
                            }`}
                          >
                            Illiquid
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingIndex(null)}
                          className="px-3 py-1 text-xs font-medium text-independence-700 hover:text-independence-800"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <div
                        className="flex items-center gap-3 cursor-pointer flex-1"
                        onClick={() => setEditingIndex(index)}
                      >
                        <span className="text-sm font-medium text-gray-500 w-16">
                          Age {event.age}
                        </span>
                        <span className="text-gray-900">
                          {event.description}
                        </span>
                        <span
                          className={`font-medium ${
                            event.eventType === "income"
                              ? "text-green-700"
                              : "text-red-600"
                          }`}
                        >
                          {event.eventType === "income" ? "+" : "-"}$
                          {event.amount?.toLocaleString()}
                        </span>
                        <span
                          className={`text-xs px-1.5 py-0.5 rounded ${
                            (event.assetType ?? "liquid") === "liquid"
                              ? "bg-blue-100 text-blue-700"
                              : "bg-amber-100 text-amber-700"
                          }`}
                          title={
                            (event.assetType ?? "liquid") === "liquid"
                              ? "Affects spendable / liquid balance"
                              : "Affects non-spendable / illiquid pool"
                          }
                        >
                          <i
                            className={`fas ${(event.assetType ?? "liquid") === "liquid" ? "fa-tint" : "fa-home"} mr-1`}
                          ></i>
                          {(event.assetType ?? "liquid") === "liquid"
                            ? "Liquid"
                            : "Illiquid"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingIndex(index)}
                          className="text-gray-500 hover:text-independence-500 p-1"
                          title="Edit"
                        >
                          <i className="fas fa-edit text-xs"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(index)}
                          className="text-gray-500 hover:text-red-700 p-1"
                          title="Delete"
                        >
                          <i className="fas fa-times"></i>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
        </div>
      )}

      {fields.length === 0 && (
        <div className="text-center py-8 text-gray-500">
          <i className="fas fa-calendar-alt text-4xl mb-3 text-gray-300"></i>
          <p>No life events added yet.</p>
          <p className="text-sm">
            This step is optional - add events if you expect significant
            one-time income or expenses.
          </p>
        </div>
      )}
    </div>
  )
}

function AgeRequired(): React.ReactElement {
  return <p className="text-xs text-red-600 mt-1">Age is required</p>
}
