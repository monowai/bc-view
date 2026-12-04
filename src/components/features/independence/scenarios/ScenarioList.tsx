import React, { useState, useCallback } from "react"
import useSwr from "swr"
import { simpleFetcher } from "@utils/api/fetchHelper"
import {
  WorkScenario,
  WorkScenarioRequest,
  WorkScenariosResponse,
} from "types/independence"
import ScenarioCard from "./ScenarioCard"
import ScenarioEditor from "./ScenarioEditor"
import EmptyState from "@components/ui/EmptyState"
import Spinner from "@components/ui/Spinner"
import Alert from "@components/ui/Alert"
import ConfirmDialog from "@components/ui/ConfirmDialog"
import {
  deletedWorkScenariosKey,
  workScenariosKey,
} from "@utils/api/client/independence"

const scenariosKey = workScenariosKey
const deletedKey = deletedWorkScenariosKey

interface ScenarioListProps {
  /** Plan currency used to default a NEW scenario. */
  defaultCurrency?: string
  /**
   * Scenario the plan being viewed runs on, so the list can say which one is
   * actually in use. Distinct from `isCurrent` — see ScenarioCard.
   */
  usedScenarioId?: string
  /** Makes the plan run on a scenario. */
  onUse?: (scenario: WorkScenario) => void
}

export default function ScenarioList({
  defaultCurrency,
  usedScenarioId,
  onUse,
}: ScenarioListProps = {}): React.ReactElement {
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingScenario, setEditingScenario] = useState<WorkScenario | null>(
    null,
  )
  const [deleteTarget, setDeleteTarget] = useState<WorkScenario | null>(null)
  // Delete and restore both mutate the overlay that drives every projection, so
  // a failure has to be visible rather than logged to the console.
  const [actionError, setActionError] = useState<string | null>(null)

  const { data, error, isLoading, mutate } = useSwr<WorkScenariosResponse>(
    scenariosKey,
    simpleFetcher(scenariosKey),
  )

  // Logically deleted scenarios, restorable with their expenses and
  // contributions intact (svc-retire #229).
  const {
    data: deletedData,
    error: deletedError,
    mutate: mutateDeleted,
  } = useSwr<WorkScenariosResponse>(deletedKey, simpleFetcher(deletedKey))

  const scenarios = data?.data || []
  // Whether the plan's named scenario still resolves. It may name one that has
  // since been deleted, which svc-retire degrades to the current scenario.
  const usesNamedScenario =
    !!usedScenarioId && scenarios.some((s) => s.id === usedScenarioId)
  const deletedScenarios = deletedData?.data || []

  const handleCreate = useCallback(() => {
    setEditingScenario(null)
    setEditorOpen(true)
  }, [])

  const handleEdit = useCallback((scenario: WorkScenario) => {
    setEditingScenario(scenario)
    setEditorOpen(true)
  }, [])

  const handleEditorClose = useCallback(() => {
    setEditorOpen(false)
    setEditingScenario(null)
  }, [])

  const handleSave = useCallback(
    async (formData: WorkScenarioRequest): Promise<void> => {
      const url = editingScenario
        ? `${scenariosKey}/${editingScenario.id}`
        : scenariosKey
      const method = editingScenario ? "PATCH" : "POST"

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      })

      if (!response.ok) {
        const body = await response.json().catch(() => ({}))
        throw new Error(
          body.message ||
            `Failed to ${editingScenario ? "update" : "create"} scenario`,
        )
      }

      mutate()
      handleEditorClose()
    },
    [editingScenario, mutate, handleEditorClose],
  )

  const handleDeleteConfirm = useCallback(async (): Promise<void> => {
    if (!deleteTarget) return
    setActionError(null)
    try {
      const response = await fetch(`${scenariosKey}/${deleteTarget.id}`, {
        method: "DELETE",
      })
      if (!response.ok) {
        setActionError(
          `Failed to delete "${deleteTarget.name}". Please try again.`,
        )
        return
      }
      mutate()
      mutateDeleted()
    } catch {
      setActionError(
        `Failed to delete "${deleteTarget.name}". Please try again.`,
      )
    } finally {
      setDeleteTarget(null)
    }
  }, [deleteTarget, mutate, mutateDeleted])

  const handleRestore = useCallback(
    async (scenarioId: string): Promise<void> => {
      setActionError(null)
      try {
        const response = await fetch(`${scenariosKey}/${scenarioId}/restore`, {
          method: "POST",
        })
        if (!response.ok) {
          setActionError("Failed to restore scenario. Please try again.")
          return
        }
        mutate()
        mutateDeleted()
      } catch {
        setActionError("Failed to restore scenario. Please try again.")
      }
    },
    [mutate, mutateDeleted],
  )

  const handleSetCurrent = useCallback(
    async (scenarioId: string): Promise<void> => {
      try {
        const response = await fetch(`${scenariosKey}/${scenarioId}/current`, {
          method: "POST",
        })
        if (response.ok) {
          mutate()
        }
      } catch (err) {
        console.error("Failed to set current scenario:", err)
      }
    },
    [mutate],
  )

  if (isLoading) {
    return (
      <div className="text-center py-8">
        <Spinner label="Loading scenarios..." />
      </div>
    )
  }

  if (error) {
    return <Alert>Failed to load work scenarios. Please try again.</Alert>
  }

  return (
    <div>
      {actionError && <Alert>{actionError}</Alert>}

      {scenarios.length === 0 ? (
        <EmptyState
          icon="fas fa-briefcase"
          title="No work scenarios yet"
          description="Add your pre-independence income, salary and expenses to project how much you can invest each month."
          action={
            <button
              onClick={handleCreate}
              className="inline-flex items-center bg-independence-700 text-white px-4 py-2 rounded-lg hover:bg-independence-800 font-medium text-sm"
            >
              <i className="fas fa-plus mr-2"></i>
              Create Your First Scenario
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-[repeat(auto-fill,20rem)]">
          {scenarios.map((scenario) => (
            <ScenarioCard
              key={scenario.id}
              scenario={scenario}
              usedByPlan={
                // A journey can name a scenario that has since been deleted.
                // svc-retire degrades that to the current one, so the list has
                // to as well — matching on the dead id would mark nothing and
                // disagree with the numbers the plan is showing.
                usesNamedScenario
                  ? scenario.id === usedScenarioId
                  : scenario.isCurrent
              }
              onUse={scenarios.length > 1 ? onUse : undefined}
              onEdit={handleEdit}
              onDelete={setDeleteTarget}
              onSetCurrent={handleSetCurrent}
            />
          ))}
          <button
            type="button"
            onClick={handleCreate}
            className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 text-sm font-medium text-gray-500 transition-colors hover:border-independence-500 hover:text-independence-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-independence-500"
          >
            <i className="fas fa-plus" aria-hidden="true"></i>
            Add scenario
          </button>
        </div>
      )}

      {(deletedScenarios.length > 0 || deletedError) && (
        <div className="mt-8 border-t border-gray-200 pt-6">
          <h3 className="text-sm font-semibold text-gray-700 mb-1">
            <i className="fas fa-trash-can-arrow-up text-gray-400 mr-2"></i>
            Recently deleted
          </h3>
          <p className="text-xs text-gray-500 mb-3">
            Restoring brings a scenario back with its expenses and
            contributions. It won&apos;t become current until you choose it.
          </p>
          {deletedError && (
            <p className="text-xs text-red-600 mb-3">
              Couldn&apos;t load deleted scenarios. Refresh to try again.
            </p>
          )}
          <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
            {deletedScenarios.map((scenario) => (
              <li
                key={scenario.id}
                className="flex items-center justify-between px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    {scenario.name}
                  </p>
                  {scenario.deletedDate && (
                    <p className="text-xs text-gray-500">
                      Deleted {scenario.deletedDate}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => handleRestore(scenario.id)}
                  className="text-sm font-medium text-independence-700 hover:text-independence-800"
                >
                  <i className="fas fa-rotate-left mr-1.5 text-xs"></i>
                  Restore
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {editorOpen && (
        <ScenarioEditor
          scenario={editingScenario}
          defaultCurrency={defaultCurrency}
          onSave={handleSave}
          onClose={handleEditorClose}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete Scenario"
          message={
            deleteTarget.isCurrent
              ? `Delete "${deleteTarget.name}"? It is your current scenario, so projections will go back to plan-driven income. You can restore it from Recently deleted.`
              : `Delete "${deleteTarget.name}"? You can restore it from Recently deleted.`
          }
          confirmLabel="Delete"
          cancelLabel="Cancel"
          variant="red"
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  )
}
