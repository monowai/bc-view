import React, { useState } from "react"
import Alert from "@components/ui/Alert"
import { useRouter } from "next/router"
import { useExecutions } from "../hooks/useExecutions"
import { TableSkeletonLoader } from "@components/ui/SkeletonLoader"
import StatusBadge from "../common/StatusBadge"
import { FormatValue } from "@components/ui/MoneyUtils"
import { formatDate } from "@utils/formatters"
import ConfirmDialog from "@components/ui/ConfirmDialog"
import { tbodyBase, hiddenSm, hiddenMd, hiddenLg } from "@utils/tableStyles"
import { canChange } from "@lib/rebalance/executionActions"
import { deleteExecution } from "@utils/api/client/rebalance"

const ExecutionList: React.FC = () => {
  const router = useRouter()
  const { executions, isLoading, error, mutate } = useExecutions()
  const [deleteExecutionId, setDeleteExecutionId] = useState<string | null>(
    null,
  )

  if (isLoading) {
    return <TableSkeletonLoader rows={3} />
  }

  if (error) {
    return <Alert variant="error">{"Failed to load executions"}</Alert>
  }

  if (executions.length === 0) {
    return (
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-8 text-center">
        <i className="fas fa-tasks text-4xl text-gray-400 mb-4"></i>
        <p className="text-gray-600 mb-4">{"No saved executions yet"}</p>
        <p className="text-sm text-gray-500">
          {
            "Start a rebalance from the Holdings page to create an execution plan."
          }
        </p>
      </div>
    )
  }

  const handleRowClick = (executionId: string): void => {
    router.push(`/rebalance/execute?executionId=${executionId}`)
  }

  const handleDeleteConfirm = async (): Promise<void> => {
    if (!deleteExecutionId) return
    try {
      const response = await deleteExecution(deleteExecutionId)
      if (response.ok) {
        mutate()
      }
    } catch (err) {
      console.error("Failed to delete execution:", err)
    }
  }

  return (
    <div className="bg-white shadow-sm border border-gray-200 rounded-lg overflow-hidden">
      <table className="min-w-full">
        <thead className="bg-gray-100">
          <tr className="border-b border-gray-200">
            <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">
              {"Execution"}
            </th>
            <th
              className={`px-4 py-3 text-left text-sm font-medium text-gray-700 ${hiddenSm}`}
            >
              {"Model"}
            </th>
            <th className="px-4 py-3 text-center text-sm font-medium text-gray-700">
              {"Portfolios"}
            </th>
            <th
              className={`px-4 py-3 text-right text-sm font-medium text-gray-700 ${hiddenMd}`}
            >
              {"Value"}
            </th>
            <th className="px-4 py-3 text-center text-sm font-medium text-gray-700">
              {"Status"}
            </th>
            <th
              className={`px-4 py-3 text-left text-sm font-medium text-gray-700 ${hiddenLg}`}
            >
              {"Updated"}
            </th>
            <th className="px-4 py-3 w-12"></th>
          </tr>
        </thead>
        <tbody className={tbodyBase}>
          {executions.map((execution) => (
            <tr
              key={execution.id}
              onClick={() => handleRowClick(execution.id)}
              className="hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <td className="px-4 py-3">
                <span className="font-medium text-blue-600">
                  {execution.name ||
                    (execution.modelName
                      ? `Plan v${execution.planVersion}`
                      : "Ad-hoc Rebalance")}
                </span>
              </td>
              <td className={`px-4 py-3 text-gray-600 ${hiddenSm}`}>
                {execution.modelName ?? "Ad-hoc"}
              </td>
              <td className="px-4 py-3 text-center">
                <span className="bg-gray-100 px-2 py-1 rounded text-sm">
                  {execution.portfolioCount}
                </span>
              </td>
              <td className={`px-4 py-3 text-right ${hiddenMd}`}>
                <FormatValue value={execution.snapshotTotalValue} />
              </td>
              <td className="px-4 py-3 text-center">
                <StatusBadge
                  status={execution.status}
                  i18nPrefix="rebalance.execution.status"
                />
              </td>
              <td className={`px-4 py-3 text-gray-500 text-sm ${hiddenLg}`}>
                {formatDate(execution.updatedAt)}
              </td>
              <td className="px-4 py-3">
                {canChange(execution) && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      setDeleteExecutionId(execution.id)
                    }}
                    className="text-gray-500 hover:text-red-700 p-1"
                    title={"Delete"}
                  >
                    <i className="fas fa-trash-alt"></i>
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {deleteExecutionId && (
        <ConfirmDialog
          title={"Delete Execution"}
          message={"Delete this execution?"}
          confirmLabel={"Delete"}
          cancelLabel={"Cancel"}
          variant="red"
          onConfirm={async () => {
            await handleDeleteConfirm()
            setDeleteExecutionId(null)
          }}
          onCancel={() => setDeleteExecutionId(null)}
        />
      )}
    </div>
  )
}

export default ExecutionList
