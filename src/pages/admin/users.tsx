import React, { useMemo, useState } from "react"
import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import useSWR from "swr"
import Alert from "@components/ui/Alert"
import Spinner from "@components/ui/Spinner"
import { rootLoader } from "@components/ui/PageLoader"
import AdminAccessDenied from "@components/features/admin/AdminAccessDenied"
import OffboardUserDialog from "@components/features/admin/OffboardUserDialog"
import { usePermissions } from "@hooks/usePermissions"
import { simpleFetcher } from "@utils/api/fetchHelper"
import { readServerMessage, throwIfFailed } from "@utils/api/client/request"
import { adminUsersUrl, adminUserUrl } from "@utils/api/client/adminUsers"
import { formatDate } from "@lib/formatters"
import { AdminUser } from "types/admin"
import { AgentQuotaOverview, AgentQuotaStatus } from "types/agent"

const OVERVIEW_URL = "/api/admin/ai-quota"

type AllowanceMode = "default" | "custom" | "unlimited" | "disabled"

interface Allowance {
  mode: AllowanceMode
  /** Only meaningful when mode is "custom". */
  limit: number
}

/**
 * Who the server says this user is: an absent entry is on the default with
 * nothing used this week (the overview lists only users with use or an
 * override).
 */
function statusFor(
  overview: AgentQuotaOverview,
  userId: string,
): AgentQuotaStatus {
  return (
    overview.users[userId] ?? {
      limit: overview.defaultLimit,
      used: 0,
      remaining: overview.defaultLimit,
      resetAt: null,
      contact: "",
      override: false,
      unlimited: false,
      verified: true,
    }
  )
}

function allowanceOf(status: AgentQuotaStatus): Allowance {
  if (!status.override) return { mode: "default", limit: status.limit }
  if (status.unlimited) return { mode: "unlimited", limit: status.limit }
  if (status.limit === 0) return { mode: "disabled", limit: 0 }
  return { mode: "custom", limit: status.limit }
}

function weekUseText(
  status: AgentQuotaStatus,
  emailConfirmed: boolean | null,
): string {
  if (emailConfirmed === false) return "None until email confirmed"
  if (status.unlimited) return "Unlimited"
  if (status.override && status.limit === 0) return "Disabled"
  return `${status.used} of ${status.limit} used`
}

function parseLimit(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null
  const n = Number(text)
  return n >= 1 ? n : null
}

/**
 * The request that applies an allowance, per the svc-agent contract. A custom
 * mode needs its parsed limit; there is no fallback that could disable a user.
 */
function saveRequest(mode: AllowanceMode, limit: number | null): RequestInit {
  if (mode === "default") return { method: "DELETE" }
  if (mode === "custom" && limit === null) {
    throw new Error("A custom allowance needs a weekly limit")
  }
  const body =
    mode === "unlimited"
      ? { unlimited: true }
      : { weeklyLimit: mode === "disabled" ? 0 : limit }
  return {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }
}

async function errorText(response: Response): Promise<string> {
  return (
    (await readServerMessage(response)) ??
    `Failed to save (HTTP ${response.status})`
  )
}

const inputClass =
  "border border-gray-300 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"

const badgeClass = "px-2 py-0.5 rounded"

function EmailState({
  confirmed,
}: {
  confirmed: boolean | null
}): React.ReactElement {
  if (confirmed === null) {
    return (
      <span title="Known once they next sign in" className="text-gray-500">
        {"Email status unknown"}
      </span>
    )
  }
  return confirmed ? (
    <span>{"Email confirmed"}</span>
  ) : (
    <span className="font-medium text-amber-700">{"Email not confirmed"}</span>
  )
}

interface UserActionsProps {
  user: AdminUser
  onChanged: () => Promise<unknown>
  onOffboard: () => void
}

/** The administrator role and offboarding, for a user who is still active. */
function UserActions({
  user,
  onChanged,
  onOffboard,
}: UserActionsProps): React.ReactElement {
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const role = user.admin ? "Remove admin" : "Make admin"
  const needsEmail = !user.admin && user.emailConfirmed !== true

  const handleRole = async (): Promise<void> => {
    setIsSaving(true)
    setError(null)
    try {
      const response = await fetch(`${adminUserUrl(user.id)}/admin`, {
        method: user.admin ? "DELETE" : "PUT",
      })
      await throwIfFailed(response, "Failed to change the administrator role")
      await onChanged()
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Failed to change the administrator role",
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 whitespace-nowrap text-sm">
        <button
          type="button"
          onClick={handleRole}
          disabled={isSaving || needsEmail}
          title={needsEmail ? "Needs a confirmed email address" : undefined}
          aria-label={`${role}: ${user.email}`}
          className="text-blue-600 hover:underline disabled:text-gray-400 disabled:no-underline disabled:cursor-not-allowed"
        >
          {role}
        </button>
        <button
          type="button"
          onClick={onOffboard}
          disabled={user.admin}
          title={user.admin ? "Remove the admin role first" : undefined}
          aria-label={`Offboard: ${user.email}`}
          className="text-red-600 hover:underline disabled:text-gray-400 disabled:no-underline disabled:cursor-not-allowed"
        >
          {"Offboard"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-600 mt-1">
          {error}
        </p>
      )}
    </>
  )
}

interface UserRowProps {
  user: AdminUser
  status: AgentQuotaStatus
  defaultLimit: number
  onSaved: () => Promise<unknown>
  onUserChanged: () => Promise<unknown>
  onOffboard: () => void
}

function UserRow({
  user,
  status,
  defaultLimit,
  onSaved,
  onUserChanged,
  onOffboard,
}: UserRowProps): React.ReactElement {
  const current = allowanceOf(status)
  const [mode, setMode] = useState<AllowanceMode>(current.mode)
  const [limitText, setLimitText] = useState<string>(
    String(current.mode === "custom" ? current.limit : defaultLimit),
  )
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const customLimit = parseLimit(limitText)
  const changed =
    mode !== current.mode ||
    (mode === "custom" && customLimit !== current.limit)
  const valid = mode !== "custom" || customLimit !== null
  const canSave = changed && valid && !isSaving

  const handleSave = async (): Promise<void> => {
    setIsSaving(true)
    setError(null)
    try {
      const response = await fetch(
        `/api/admin/ai-quota/${encodeURIComponent(user.id)}`,
        saveRequest(mode, customLimit),
      )
      if (response.ok) {
        await onSaved()
      } else {
        setError(await errorText(response))
      }
    } catch {
      setError("Failed to save allowance")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <tr data-testid={`user-row-${user.id}`} className="hover:bg-gray-50">
      <td className="px-4 py-3 text-gray-900">
        <div className="font-medium">{user.email}</div>
        <div className="flex items-center gap-2 text-xs text-gray-600 whitespace-nowrap">
          <span data-testid="email-state">
            <EmailState confirmed={user.emailConfirmed} />
          </span>
          {!user.active && (
            <span className={`${badgeClass} bg-gray-100`}>{"Inactive"}</span>
          )}
          {user.admin && (
            <span className={`${badgeClass} bg-blue-50 text-blue-700`}>
              {"Admin"}
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">
        {formatDate(user.since)}
      </td>
      <td className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap">
        {user.lastSeen ? formatDate(user.lastSeen) : "—"}
      </td>
      <td
        data-testid="quota-use"
        className="px-4 py-3 text-sm text-gray-600 whitespace-nowrap"
      >
        {weekUseText(status, user.emailConfirmed)}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <select
            aria-label={`Allowance for ${user.email}`}
            value={mode}
            onChange={(e) => setMode(e.target.value as AllowanceMode)}
            className={inputClass}
          >
            <option value="default">{`Default (${defaultLimit})`}</option>
            <option value="custom">{"Custom"}</option>
            <option value="unlimited">{"Unlimited"}</option>
            <option value="disabled">{"Disabled"}</option>
          </select>
          {mode === "custom" && (
            <input
              type="number"
              min="1"
              step="1"
              aria-label={`Weekly limit for ${user.email}`}
              value={limitText}
              onChange={(e) => setLimitText(e.target.value)}
              className={`${inputClass} w-20`}
            />
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            aria-label={`Save allowance for ${user.email}`}
            className={`px-3 py-1 text-sm text-white rounded-lg transition-colors ${
              canSave
                ? "bg-blue-600 hover:bg-blue-700"
                : "bg-gray-400 cursor-not-allowed"
            }`}
          >
            {isSaving ? <Spinner label={"Saving..."} /> : "Save"}
          </button>
        </div>
        {error && (
          <p role="alert" className="text-xs text-red-600 mt-1">
            {error}
          </p>
        )}
      </td>
      <td className="px-4 py-3">
        {user.active && (
          <UserActions
            user={user}
            onChanged={onUserChanged}
            onOffboard={onOffboard}
          />
        )}
      </td>
    </tr>
  )
}

export default withPageAuthRequired(function UsersAdmin(): React.ReactElement {
  const { admin: isAdmin, isLoading: isAdminLoading } = usePermissions()
  const [filter, setFilter] = useState("")
  const [offboarding, setOffboarding] = useState<AdminUser | null>(null)

  const canLoad = isAdmin && !isAdminLoading
  const users = useSWR<{ data: AdminUser[] }>(
    canLoad ? adminUsersUrl : null,
    simpleFetcher(adminUsersUrl),
  )
  const overview = useSWR<{ data: AgentQuotaOverview }>(
    canLoad ? OVERVIEW_URL : null,
    simpleFetcher(OVERVIEW_URL),
  )

  const visibleUsers = useMemo(() => {
    const all = users.data?.data ?? []
    const needle = filter.trim().toLowerCase()
    return needle
      ? all.filter((u) => u.email.toLowerCase().includes(needle))
      : all
  }, [users.data, filter])

  if (isAdminLoading) {
    return rootLoader("Loading...")
  }

  if (!isAdmin) {
    return <AdminAccessDenied />
  }

  const quota = overview.data?.data
  const loadError = users.error || overview.error
  const isLoading = !loadError && (!users.data || !quota)

  return (
    <div className="max-w-7xl mx-auto py-6 px-4">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{"Users"}</h1>
        <p className="text-gray-600 mt-1">
          {"Set AI allowances, choose administrators and offboard accounts."}
        </p>
        <p className="text-sm text-gray-500 mt-2">
          <i className="fas fa-info-circle mr-1" aria-hidden="true"></i>
          {
            "A user whose email is not confirmed gets no AI reviews, whatever their allowance. The admin role is recorded here, but access still comes from the Auth0 role for now."
          }
        </p>
      </div>

      {loadError && (
        <Alert variant="error" className="mb-4">
          {"Failed to load users or AI allowances."}
        </Alert>
      )}

      <div className="mb-4">
        <label htmlFor="user-filter" className="sr-only">
          {"Filter by email"}
        </label>
        <input
          id="user-filter"
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter by email"
          className="w-full md:w-80 border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
        {isLoading ? (
          <div className="p-8 text-center text-gray-500">
            <Spinner label={"Loading..."} size="lg" />
          </div>
        ) : loadError ? null : !quota || visibleUsers.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            <i className="fas fa-users text-4xl mb-3"></i>
            <p>{"No users found"}</p>
          </div>
        ) : (
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-700">
                  {"Email"}
                </th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-700">
                  {"Member since"}
                </th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-700">
                  {"Last seen"}
                </th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-700">
                  {"This week"}
                </th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-700">
                  {"Weekly allowance"}
                </th>
                <th className="text-left px-4 py-3 text-sm font-medium text-gray-700">
                  {"Actions"}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {visibleUsers.map((user) => (
                <UserRow
                  key={user.id}
                  user={user}
                  status={statusFor(quota, user.id)}
                  defaultLimit={quota.defaultLimit}
                  onSaved={() => overview.mutate()}
                  onUserChanged={() => users.mutate()}
                  onOffboard={() => setOffboarding(user)}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>

      {offboarding && (
        <OffboardUserDialog
          user={offboarding}
          onClose={() => setOffboarding(null)}
          onOffboarded={() => {
            setOffboarding(null)
            void users.mutate()
          }}
        />
      )}
    </div>
  )
})
