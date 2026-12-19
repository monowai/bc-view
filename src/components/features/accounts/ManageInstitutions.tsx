import React, { useId, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/router"
import type { AssetWithoutInstitution, Institution } from "types/beancounter"
import Alert from "@components/ui/Alert"
import ConfirmDialog from "@components/ui/ConfirmDialog"
import Spinner from "@components/ui/Spinner"
import InstitutionPicker from "@components/features/accounts/InstitutionPicker"
import { FIELD_CLASS } from "@components/features/accounts/BulkEditParts"
import {
  AddInstitutionFields,
  QUIET_BUTTON,
  useAddInstitution,
} from "@components/features/accounts/AddInstitution"
import {
  useManageInstitutions,
  type ManageInstitutionsState,
} from "@components/features/accounts/useManageInstitutions"
import { useDiscardPrompt } from "@hooks/useDiscardPrompt"
import { usePermissions } from "@hooks/usePermissions"
import {
  canMerge,
  cleanInstitutionName,
  institutionSections,
  mergeTargets,
  type AssignResult,
} from "@lib/assets/institutions"
import { countOf } from "@lib/formatters"

const ACCOUNTS_PATH = "/accounts"
const CELL = "px-3 py-2"
/** Every row lines up on the 32px line of its field, as on Update values. */
const LINE_CELL = `${CELL} align-top leading-8`
const HEAD_CELL = `${CELL} text-left`
const CARD = "mb-6 bg-white shadow rounded-lg"
const CARD_HEADER =
  "flex flex-wrap items-center gap-3 px-4 py-3 border-b border-gray-200"
const PRIMARY_BUTTON =
  "px-4 py-2 rounded-md text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
const ROW_BUTTON = `${QUIET_BUTTON} py-1`
const SELECT_CLASS = `h-8 w-full max-w-xs ${FIELD_CLASS}`

function Loading(): React.ReactElement {
  return (
    <p role="status" className="py-8 text-center text-gray-600">
      <Spinner label="Loading…" />
    </p>
  )
}

/** A card with its heading, which also names the region. */
function Section({
  title,
  action,
  children,
}: {
  title: string
  action?: React.ReactNode
  children: React.ReactNode
}): React.ReactElement {
  const id = useId()
  return (
    <section aria-labelledby={id} className={CARD}>
      <div className={CARD_HEADER}>
        <h2 id={id} className="text-base font-semibold text-gray-900">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function EmptyNote({ text }: { text: string }): React.ReactElement {
  return <p className="px-4 py-6 text-sm text-gray-600">{text}</p>
}

/** What the last Save did: what failed, and how many assets were given one. */
function SaveOutcome({
  outcome,
}: {
  outcome: AssignResult
}): React.ReactElement {
  const assigned = outcome.assignedIds.length
  if (outcome.errors.length === 0) {
    return (
      <Alert variant="success" className="m-4">
        {`Saved. ${countOf(assigned, "asset")} given an institution.`}
      </Alert>
    )
  }
  return (
    <Alert className="m-4">
      <ul className="space-y-1">
        {outcome.errors.map((error) => (
          <li key={error}>{error}</li>
        ))}
      </ul>
      <p className="mt-1">
        {assigned > 0
          ? `${countOf(assigned, "other asset")} given an institution. What failed keeps its pick.`
          : "Nothing was saved. Each pick is kept to try again."}
      </p>
    </Alert>
  )
}

function MissingRow({
  asset,
  state,
}: {
  asset: AssetWithoutInstitution
  state: ManageInstitutionsState
}): React.ReactElement {
  return (
    <tr>
      <th scope="row" className={`${LINE_CELL} text-left font-normal`}>
        <span className="font-medium text-gray-900">{asset.name}</span>
        <span className="ml-2 text-xs text-gray-500">
          {asset.code} · {asset.currency}
        </span>
      </th>
      <td className={`${LINE_CELL} text-gray-600`}>{asset.category}</td>
      <td className={`${CELL} align-top`}>
        <InstitutionPicker
          aria-label={`Institution for ${asset.name}`}
          value={state.picks[asset.assetId] ?? ""}
          onChange={(institutionId) => state.pick(asset.assetId, institutionId)}
          institutions={state.catalogue.institutions}
          add={state.catalogue.add}
          disabled={state.saving}
          className={SELECT_CLASS}
        />
      </td>
    </tr>
  )
}

/** The assets svc-data lists with no institution, each with a picker, under one Save. */
function MissingSection({
  state,
}: {
  state: ManageInstitutionsState
}): React.ReactElement {
  const assets = state.missing?.assets
  const save =
    assets && assets.length > 0 ? (
      <button
        type="button"
        onClick={() => void state.save()}
        disabled={state.saving || !state.hasPicks}
        className={`ml-auto ${PRIMARY_BUTTON}`}
      >
        {state.saving ? "Saving..." : "Save"}
      </button>
    ) : null
  return (
    <Section title="Assets without an institution" action={save}>
      {state.outcome && <SaveOutcome outcome={state.outcome} />}
      {!assets ? (
        state.missingError ? (
          <Alert className="m-4">{state.missingError.message}</Alert>
        ) : (
          <Loading />
        )
      ) : assets.length === 0 ? (
        <EmptyNote text="Every account and fund has an institution." />
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr className="text-xs font-medium uppercase tracking-wider text-gray-500">
                <th className={HEAD_CELL}>{"Asset"}</th>
                <th className={HEAD_CELL}>{"Category"}</th>
                <th className={HEAD_CELL}>{"Institution"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {assets.map((asset) => (
                <MissingRow key={asset.assetId} asset={asset} state={state} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  )
}

interface RowActions {
  busy: boolean
  /** Resolves to whether the rename worked. */
  onRename: (institution: Institution, name: string) => Promise<boolean>
  onMerge: (source: Institution, target: Institution) => void
  onDelete: (institution: Institution) => void
}

/** Renaming one in place: its name to edit, then Save or Cancel. */
function RenameCells({
  institution,
  busy,
  onSave,
  onCancel,
}: {
  institution: Institution
  busy: boolean
  onSave: (name: string) => void
  onCancel: () => void
}): React.ReactElement {
  const [draft, setDraft] = useState(institution.name)
  const name = cleanInstitutionName(draft)
  return (
    <>
      <th scope="row" className={`${CELL} text-left font-normal`}>
        <input
          type="text"
          aria-label={`Name of ${institution.name}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onCancel()
            if (e.key === "Enter" && name && name !== institution.name)
              onSave(name)
          }}
          disabled={busy}
          // The user just asked to rename it.
          autoFocus
          className={`h-8 w-full max-w-xs ${FIELD_CLASS}`}
        />
      </th>
      <td className={`${CELL} text-right whitespace-nowrap`}>
        <span className="inline-flex gap-2">
          <button
            type="button"
            aria-label="Save name"
            onClick={() => name && onSave(name)}
            disabled={busy || !name || name === institution.name}
            className={`${PRIMARY_BUTTON} py-1`}
          >
            {"Save"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className={ROW_BUTTON}
          >
            {"Cancel"}
          </button>
        </span>
      </td>
    </>
  )
}

/** Choosing where to merge one into, in svc-data's order; the confirm follows. */
function MergeCells({
  institution,
  targets,
  busy,
  onMerge,
  onCancel,
}: {
  institution: Institution
  targets: Institution[]
  busy: boolean
  onMerge: (target: Institution) => void
  onCancel: () => void
}): React.ReactElement {
  const [targetId, setTargetId] = useState("")
  const target = targets.find((t) => t.id === targetId)
  return (
    <>
      <th scope="row" className={`${LINE_CELL} text-left font-normal`}>
        <span className="font-medium text-gray-900">{institution.name}</span>
      </th>
      <td className={`${CELL} text-right whitespace-nowrap`}>
        <span className="inline-flex items-center gap-2">
          <select
            aria-label={`Merge ${institution.name} into`}
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            disabled={busy}
            className={SELECT_CLASS}
          >
            <option value="">{"Choose…"}</option>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => target && onMerge(target)}
            disabled={busy || !target}
            className={`${PRIMARY_BUTTON} py-1`}
          >
            {"Merge"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className={ROW_BUTTON}
          >
            {"Cancel"}
          </button>
        </span>
      </td>
    </>
  )
}

/**
 * One institution. svc-data's `editable` decides whether it can be renamed or
 * deleted; only the user's own is ever merged away.
 */
function InstitutionRow({
  institution,
  all,
  actions,
}: {
  institution: Institution
  all: Institution[]
  actions: RowActions
}): React.ReactElement {
  const [mode, setMode] = useState<"rest" | "rename" | "merge">("rest")
  const { busy } = actions
  const rest = (): void => setMode("rest")
  return (
    <tr>
      {mode === "rename" ? (
        <RenameCells
          institution={institution}
          busy={busy}
          onSave={(name) =>
            void actions.onRename(institution, name).then((ok) => ok && rest())
          }
          onCancel={rest}
        />
      ) : mode === "merge" ? (
        <MergeCells
          institution={institution}
          targets={mergeTargets(all, institution)}
          busy={busy}
          onMerge={(target) => actions.onMerge(institution, target)}
          onCancel={rest}
        />
      ) : (
        <>
          <th scope="row" className={`${LINE_CELL} text-left font-normal`}>
            <span className="font-medium text-gray-900">
              {institution.name}
            </span>
          </th>
          <td className={`${CELL} text-right whitespace-nowrap`}>
            {institution.editable && (
              <span className="inline-flex gap-2">
                <button
                  type="button"
                  aria-label={`Rename ${institution.name}`}
                  onClick={() => setMode("rename")}
                  disabled={busy}
                  className={ROW_BUTTON}
                >
                  {"Rename"}
                </button>
                {canMerge(institution) && (
                  <button
                    type="button"
                    aria-label={`Merge ${institution.name} into…`}
                    onClick={() => setMode("merge")}
                    disabled={busy}
                    className={ROW_BUTTON}
                  >
                    {"Merge into…"}
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Delete ${institution.name}`}
                  onClick={() => actions.onDelete(institution)}
                  disabled={busy}
                  className={`${ROW_BUTTON} text-red-600`}
                >
                  {"Delete"}
                </button>
              </span>
            )}
          </td>
        </>
      )}
    </tr>
  )
}

function InstitutionTable({
  institutions,
  all,
  actions,
}: {
  institutions: Institution[]
  all: Institution[]
  actions: RowActions
}): React.ReactElement {
  return (
    <table className="min-w-full divide-y divide-gray-200 text-sm">
      <tbody className="divide-y divide-gray-200">
        {institutions.map((institution) => (
          <InstitutionRow
            // A rename gives the row its new name to start from.
            key={`${institution.id}:${institution.name}`}
            institution={institution}
            all={all}
            actions={actions}
          />
        ))}
      </tbody>
    </table>
  )
}

/** A name field and its Add, at the foot of a section. */
function AddRow({
  add,
  label,
  busy,
}: {
  add: (name: string) => Promise<Institution>
  label: string
  busy: boolean
}): React.ReactElement {
  const adder = useAddInstitution(add)
  return (
    <div className="border-t border-gray-200 px-4 py-3">
      <div
        className="flex max-w-md gap-2"
        onKeyDown={(e) => {
          if (e.key !== "Enter") return
          e.preventDefault()
          void adder.submit()
        }}
      >
        <AddInstitutionFields
          state={adder}
          onAdd={() => void adder.submit()}
          disabled={busy}
          label={label}
        />
      </div>
      {adder.error && <Alert className="mt-2">{adder.error}</Alert>}
    </div>
  )
}

/** The user's own and the shared catalogue, or why they are not there. */
function CatalogueSections({
  state,
  admin,
  actions,
}: {
  state: ManageInstitutionsState
  admin: boolean
  actions: RowActions
}): React.ReactElement {
  const { institutions, error } = state.catalogue
  if (!institutions) {
    return error ? <Alert>{error.message}</Alert> : <Loading />
  }
  const { own, shared } = institutionSections(institutions)
  return (
    <>
      <Section title="Your institutions">
        <p className="px-4 pt-3 text-sm text-gray-600">
          {"Only you see these."}
        </p>
        {own.length === 0 ? (
          <EmptyNote text="You have not added an institution of your own." />
        ) : (
          <InstitutionTable
            institutions={own}
            all={institutions}
            actions={actions}
          />
        )}
        <AddRow
          add={state.catalogue.add}
          label="New institution name"
          busy={actions.busy}
        />
      </Section>
      <Section title="Shared">
        <p className="px-4 pt-3 text-sm text-gray-600">
          {"The catalogue every user picks from."}
        </p>
        {shared.length === 0 ? (
          <EmptyNote text="No shared institutions yet." />
        ) : (
          <InstitutionTable
            institutions={shared}
            all={institutions}
            actions={actions}
          />
        )}
        {/* Only an admin adds to the catalogue, the first one included. */}
        {admin && (
          <AddRow
            add={(name) => state.catalogue.add(name, true)}
            label="New shared institution name"
            busy={actions.busy}
          />
        )}
      </Section>
    </>
  )
}

interface Merging {
  source: Institution
  target: Institution
}

/**
 * Institutions in one place: give the assets without one theirs, and rename,
 * merge or delete the user's own. The shared catalogue is read-only unless
 * svc-data marks an entry editable.
 */
export default function ManageInstitutions(): React.ReactElement {
  const state = useManageInstitutions()
  const router = useRouter()
  const { admin } = usePermissions()
  const discard = useDiscardPrompt(state.hasPicks, () => {
    void router.push(ACCOUNTS_PATH)
  })
  const [deleting, setDeleting] = useState<Institution | null>(null)
  const [merging, setMerging] = useState<Merging | null>(null)

  const actions: RowActions = {
    busy: state.changing || state.saving,
    onRename: (institution, name) =>
      state.change(
        () => state.catalogue.rename(institution.id, name),
        "Failed to rename the institution",
      ),
    onMerge: (source, target) => setMerging({ source, target }),
    onDelete: setDeleting,
  }

  // A confirm that failed stays open, with the reason, until cancelled.
  const confirmDelete = async (institution: Institution): Promise<void> => {
    const done = await state.change(
      () => state.catalogue.remove(institution.id),
      "Failed to delete the institution",
    )
    if (done) setDeleting(null)
  }

  const confirmMerge = async ({ source, target }: Merging): Promise<void> => {
    const done = await state.change(
      () => state.catalogue.merge(source.id, target.id),
      "Failed to merge the institution",
    )
    if (done) setMerging(null)
  }
  const confirming = deleting !== null || merging !== null

  return (
    <div className="p-4">
      <div className="mb-4">
        <Link
          href={ACCOUNTS_PATH}
          onClick={(e) => {
            e.preventDefault()
            discard.requestClose()
          }}
          className="text-sm text-blue-700 hover:underline"
        >
          {"← Custom Assets"}
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">{"Institutions"}</h1>
        <p className="mt-1 text-sm text-gray-600">
          {
            "The banks and fund houses your accounts and funds are held with. Update values groups them by institution."
          }
        </p>
      </div>

      <MissingSection state={state} />
      {state.changeError && !confirming && (
        <Alert className="mb-4">{state.changeError}</Alert>
      )}
      <CatalogueSections state={state} admin={admin} actions={actions} />

      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          message="Its accounts and funds stay, with no institution."
          confirmLabel="Delete"
          loadingLabel="Deleting..."
          isSubmitting={state.changing}
          variant="red"
          error={state.changeError}
          onConfirm={() => void confirmDelete(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
      {merging && (
        <ConfirmDialog
          title={`Merge ${merging.source.name} into ${merging.target.name}?`}
          message={`Your assets held with ${merging.source.name} move to ${merging.target.name}, and ${merging.source.name} is deleted.`}
          confirmLabel="Merge"
          loadingLabel="Merging..."
          isSubmitting={state.changing}
          variant="blue"
          error={state.changeError}
          onConfirm={() => void confirmMerge(merging)}
          onCancel={() => setMerging(null)}
        />
      )}
      {discard.prompt}
    </div>
  )
}
