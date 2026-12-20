import React, { useEffect, useState } from "react"
import type { AssetWithoutInstitution, Institution } from "types/beancounter"
import Alert from "@components/ui/Alert"
import ConfirmDialog from "@components/ui/ConfirmDialog"
import Spinner from "@components/ui/Spinner"
import CountrySelect from "@components/features/countries/CountrySelect"
import TabBar, { type TabItem } from "@components/ui/TabBar"
import InstitutionPicker from "@components/features/accounts/InstitutionPicker"
import {
  CARD_CLASS,
  DUE_PILL,
  FIELD_CLASS,
  TEXT_BUTTON,
} from "@components/features/accounts/BulkEditParts"
import ActionMenu, { type ActionMenuItem } from "@components/ui/ActionMenu"
import { useAddInstitution } from "@components/features/accounts/AddInstitution"
import { useInstitutions } from "@components/features/accounts/useInstitutions"
import {
  useManageInstitutions,
  type ManageInstitutionsState,
} from "@components/features/accounts/useManageInstitutions"
import { usePermissions } from "@hooks/usePermissions"
import {
  canMerge,
  cleanInstitutionName,
  institutionLabel,
  institutionSections,
  mergeTargets,
  type InstitutionSections,
  needsCountryCount,
  type AssignResult,
} from "@lib/assets/institutions"
import type { InstitutionChange } from "@utils/api/client/institutions"
import { countryName } from "@lib/countries"
import { countOf } from "@lib/formatters"

const CELL = "px-3 py-2"
/** Every row lines up on the 32px line of its field, as on Update values. */
const LINE_CELL = `${CELL} align-top leading-8`
const HEAD_CELL = `${CELL} text-left`
const PRIMARY_BUTTON =
  "px-4 py-2 rounded-md text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed"
const SELECT_CLASS = `h-8 w-full max-w-xs ${FIELD_CLASS}`

/** A list still on its way. */
export function Loading({
  label = "Loading…",
}: {
  label?: string
}): React.ReactElement {
  return (
    <p role="status" className="py-8 text-center text-gray-600">
      <Spinner label={label} />
    </p>
  )
}

/** The body's sections, each a tab. */
const SECTIONS = ["missing", "yours", "shared"] as const
type InstitutionSection = (typeof SECTIONS)[number]

const isSection = (value: string | undefined): value is InstitutionSection =>
  SECTIONS.some((section) => section === value)
const TABS_ID = "institutions"

/** The open tab's panel: one flat card, its line of intro first; the tab names it. */
function Panel({
  section,
  intro,
  detail,
  action,
  children,
}: {
  section: InstitutionSection
  intro: string
  /** A second line under the intro, such as how many need a country. */
  detail?: string
  action?: React.ReactNode
  children: React.ReactNode
}): React.ReactElement {
  return (
    <div
      role="tabpanel"
      id={`${TABS_ID}-panel-${section}`}
      aria-labelledby={`${TABS_ID}-tab-${section}`}
      className={CARD_CLASS}
    >
      <div className="border-b border-gray-200 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-gray-600">{intro}</p>
          {action}
        </div>
        {detail && <p className="mt-1 text-sm text-gray-600">{detail}</p>}
      </div>
      {children}
    </div>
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
  // The list with the asset's country first, shared by every asset in it.
  const list = useInstitutions(asset.country)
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
          institutions={list.institutions}
          add={list.add}
          defaultCountry={asset.country ?? ""}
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
        disabled={state.saving || state.pickCount === 0}
        className={`ml-auto ${PRIMARY_BUTTON}`}
      >
        {state.saving ? "Saving..." : "Save"}
      </button>
    ) : null
  return (
    <Panel
      section="missing"
      intro="Accounts and funds held with no institution. Pick one for each, then Save."
      action={save}
    >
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
    </Panel>
  )
}

interface RowActions {
  busy: boolean
  /** Resolves to why the edit failed, or null when it worked. */
  onEdit: (
    institution: Institution,
    change: InstitutionChange,
  ) => Promise<string | null>
  onMerge: (source: Institution, target: Institution) => void
  onDelete: (institution: Institution) => void
}

/*
 * The lists are one table with fixed columns, name, country and actions, so
 * every row and the add row under them line up. Below `sm` each row stacks its
 * name over its country with the actions on the right, and the add row stacks
 * its fields full width.
 */
/** A cell's padding from `sm` up, where the table is a table. */
const SM_CELL = "sm:px-3 sm:py-2 sm:align-top"
const ROW = "grid grid-cols-[1fr_auto] gap-x-3 px-4 py-2 sm:table-row sm:p-0"
const NAME_CELL = `col-start-1 leading-8 text-left font-normal ${SM_CELL}`
const COUNTRY_CELL = `col-start-1 row-start-2 leading-8 text-gray-600 ${SM_CELL} sm:whitespace-nowrap`
const ACTION_CELL = `col-start-2 row-span-2 row-start-1 self-start text-right whitespace-nowrap leading-8 ${SM_CELL}`
const FIELD = `h-8 w-full ${FIELD_CLASS}`
const MENU_TRIGGER =
  "inline-flex h-8 w-8 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:text-gray-300 disabled:hover:bg-transparent dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
const SMALL_PRIMARY = `${PRIMARY_BUTTON} py-1`

/** Its country's name, or a pill saying it has none yet. */
function CountryCell({
  institution,
}: {
  institution: Institution
}): React.ReactElement {
  return (
    <td className={COUNTRY_CELL}>
      {institution.country ? (
        countryName(institution.country)
      ) : (
        <span className={DUE_PILL}>{"Needs a country"}</span>
      )}
    </td>
  )
}

function NameCell({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement {
  return (
    <th scope="row" className={NAME_CELL}>
      {children}
    </th>
  )
}

/** An in-place change's actions: the one that commits it, and Cancel. */
function ConfirmCancelCell({
  label,
  ariaLabel,
  onConfirm,
  ready,
  busy,
  onCancel,
}: {
  label: string
  ariaLabel?: string
  onConfirm: () => void
  /** Whether there is something to commit. */
  ready: boolean
  busy: boolean
  onCancel: () => void
}): React.ReactElement {
  return (
    <td className={ACTION_CELL}>
      <span className="inline-flex items-center gap-3">
        <button
          type="button"
          aria-label={ariaLabel}
          onClick={onConfirm}
          disabled={busy || !ready}
          className={SMALL_PRIMARY}
        >
          {label}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className={TEXT_BUTTON}
        >
          {"Cancel"}
        </button>
      </span>
    </td>
  )
}

/** What the edit changes: only the fields that differ from [institution]. */
const changeOf = (
  institution: Institution,
  name: string,
  country: string,
): InstitutionChange => ({
  ...(name !== institution.name && { name }),
  ...(country !== (institution.country ?? "") && { country }),
})

/**
 * Editing one in place: its name and country, then Save or Cancel. A save
 * svc-data refuses, such as a name and country another one has, says why here.
 */
function EditCells({
  institution,
  busy,
  onSave,
  onCancel,
}: {
  institution: Institution
  busy: boolean
  onSave: (change: InstitutionChange) => Promise<string | null>
  onCancel: () => void
}): React.ReactElement {
  const [draft, setDraft] = useState(institution.name)
  const [country, setCountry] = useState(institution.country ?? "")
  const [error, setError] = useState<string | null>(null)
  const name = cleanInstitutionName(draft)
  const change = name ? changeOf(institution, name, country) : {}
  const ready = Boolean(name && country) && Object.keys(change).length > 0
  const save = async (): Promise<void> => {
    if (ready) setError(await onSave(change))
  }
  return (
    <>
      <NameCell>
        <input
          type="text"
          aria-label={`Name of ${institution.name}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onCancel()
            if (e.key === "Enter") void save()
          }}
          disabled={busy}
          // The user just asked to edit it.
          autoFocus
          className={FIELD}
        />
        {error && <Alert className="mt-2">{error}</Alert>}
      </NameCell>
      <td className={COUNTRY_CELL}>
        <CountrySelect
          value={country}
          onChange={setCountry}
          label={`Country of ${institution.name}`}
          disabled={busy}
          className={FIELD}
        />
      </td>
      <ConfirmCancelCell
        label="Save"
        ariaLabel="Save changes"
        onConfirm={() => void save()}
        ready={ready}
        busy={busy}
        onCancel={onCancel}
      />
    </>
  )
}

/**
 * Choosing where to merge one into, in svc-data's order, in place of its
 * country; the confirm follows.
 */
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
      <NameCell>
        <span className="font-medium text-gray-900">{institution.name}</span>
      </NameCell>
      <td className={COUNTRY_CELL}>
        <select
          aria-label={`Merge ${institution.name} into`}
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
          disabled={busy}
          className={FIELD}
        >
          <option value="">{"Choose…"}</option>
          {targets.map((t) => (
            <option key={t.id} value={t.id}>
              {institutionLabel(t)}
            </option>
          ))}
        </select>
      </td>
      <ConfirmCancelCell
        label="Merge"
        onConfirm={() => target && onMerge(target)}
        ready={Boolean(target)}
        busy={busy}
        onCancel={onCancel}
      />
    </>
  )
}

/**
 * One institution. svc-data's `editable` decides whether its name and country
 * can be changed, or it deleted; only the user's own is ever merged away.
 * Edit stays on the row; merge and delete wait in its menu.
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
  const [mode, setMode] = useState<"rest" | "edit" | "merge">("rest")
  const { busy } = actions
  const rest = (): void => setMode("rest")
  const menu: ActionMenuItem[] = [
    ...(canMerge(institution)
      ? [{ label: "Merge into…", onSelect: () => setMode("merge") }]
      : []),
    {
      label: "Delete",
      destructive: true,
      onSelect: () => actions.onDelete(institution),
    },
  ]
  return (
    <tr className={ROW}>
      {mode === "edit" ? (
        <EditCells
          institution={institution}
          busy={busy}
          onSave={async (change) => {
            const failure = await actions.onEdit(institution, change)
            if (!failure) rest()
            return failure
          }}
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
          <NameCell>
            <span className="font-medium text-gray-900">
              {institution.name}
            </span>
          </NameCell>
          <CountryCell institution={institution} />
          <td className={ACTION_CELL}>
            {institution.editable && (
              <span className="inline-flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Edit ${institution.name}`}
                  onClick={() => setMode("edit")}
                  disabled={busy}
                  className={TEXT_BUTTON}
                >
                  {"Edit"}
                </button>
                <ActionMenu
                  label={`Actions for ${institution.name}`}
                  items={menu}
                  className="relative inline-block align-top text-left"
                  triggerClassName={MENU_TRIGGER}
                  triggerProps={{ disabled: busy }}
                />
              </span>
            )}
          </td>
        </>
      )}
    </tr>
  )
}

/** A name field, its country and its Add, in the table's own columns. */
function AddRow({
  add,
  shared,
  busy,
}: {
  add: (name: string, country: string, shared?: boolean) => Promise<Institution>
  /** Adds to the shared catalogue, an admin's to do, not the user's own. */
  shared: boolean
  busy: boolean
}): React.ReactElement {
  const { addLabel: label, addCountryLabel: countryLabel } =
    SECTION_COPY[shared ? "shared" : "yours"]
  const adder = useAddInstitution((name, country) => add(name, country, shared))
  const disabled = busy || adder.isAdding
  const submit = (): void => void adder.submit()
  return (
    <tr
      className="flex flex-col gap-2 border-t border-gray-200 px-4 py-3 sm:table-row sm:p-0"
      onKeyDown={(e) => {
        if (e.key !== "Enter") return
        e.preventDefault()
        submit()
      }}
    >
      <td className={`block sm:table-cell ${SM_CELL}`}>
        <input
          type="text"
          aria-label={label}
          value={adder.newName}
          onChange={(e) => adder.setNewName(e.target.value)}
          placeholder="Bank or fund house"
          disabled={disabled}
          className={FIELD}
        />
        {adder.error && <Alert className="mt-2">{adder.error}</Alert>}
      </td>
      <td className={`block sm:table-cell ${SM_CELL}`}>
        <CountrySelect
          value={adder.country}
          onChange={adder.setCountry}
          label={countryLabel}
          disabled={disabled}
          className={FIELD}
        />
      </td>
      <td className={`block sm:table-cell ${SM_CELL} sm:text-right`}>
        <button
          type="button"
          onClick={submit}
          disabled={!adder.name || !adder.country || disabled}
          className={`w-full sm:w-auto ${SMALL_PRIMARY}`}
        >
          {adder.isAdding ? "Adding..." : "Add"}
        </button>
      </td>
    </tr>
  )
}

/**
 * The institutions, then the add row when there is one, in one table of
 * fixed columns; [empty] says so when there are none.
 */
function InstitutionTable({
  institutions,
  all,
  actions,
  empty,
  addRow,
}: {
  institutions: Institution[]
  all: Institution[]
  actions: RowActions
  empty: string
  addRow?: React.ReactNode
}): React.ReactElement {
  return (
    <table className="block w-full text-sm sm:table sm:table-fixed">
      <colgroup>
        <col className="sm:w-[40%]" />
        <col className="sm:w-[32%]" />
        <col />
      </colgroup>
      <tbody className="block divide-y divide-gray-200 sm:table-row-group">
        {institutions.length === 0 ? (
          <tr className="block sm:table-row">
            <td colSpan={3} className="block sm:table-cell">
              <EmptyNote text={empty} />
            </td>
          </tr>
        ) : (
          institutions.map((institution) => (
            <InstitutionRow
              // An edit gives the row its new name and country to start from.
              key={`${institution.id}:${institution.name}:${institution.country}`}
              institution={institution}
              all={all}
              actions={actions}
            />
          ))
        )}
      </tbody>
      {addRow && (
        <tfoot className="block sm:table-footer-group">{addRow}</tfoot>
      )}
    </table>
  )
}

/** What each catalogue section says. */
const SECTION_COPY = {
  yours: {
    intro: "Only you see these.",
    empty: "You have not added an institution of your own.",
    addLabel: "New institution name",
    addCountryLabel: "Country of new institution",
  },
  shared: {
    intro: "The catalogue every user picks from.",
    empty: "No shared institutions yet.",
    addLabel: "New shared institution name",
    addCountryLabel: "Country of new shared institution",
  },
} as const

/** The user's own, or the shared catalogue, or why they are not there. */
function CatalogueSection({
  section,
  split,
  state,
  admin,
  actions,
}: {
  section: "yours" | "shared"
  split: InstitutionSections
  state: ManageInstitutionsState
  admin: boolean
  actions: RowActions
}): React.ReactElement {
  const { institutions, error } = state.catalogue
  const copy = SECTION_COPY[section]
  if (!institutions) {
    return (
      <Panel section={section} intro={copy.intro}>
        {error ? <Alert className="m-4">{error.message}</Alert> : <Loading />}
      </Panel>
    )
  }
  const yours = section === "yours"
  const needCountry = needsCountryCount(split.own)
  return (
    <Panel
      section={section}
      intro={copy.intro}
      detail={
        yours && needCountry > 0
          ? `${countOf(needCountry, "institution")} ${needCountry === 1 ? "needs" : "need"} a country.`
          : undefined
      }
    >
      <InstitutionTable
        institutions={yours ? split.own : split.shared}
        all={institutions}
        actions={actions}
        empty={copy.empty}
        addRow={
          // Only an admin adds to the catalogue, the first one included.
          (yours || admin) && (
            <AddRow
              add={state.catalogue.add}
              shared={!yours}
              busy={actions.busy}
            />
          )
        }
      />
    </Panel>
  )
}

/**
 * The tabs and which is open. Unassigned shows while svc-data counts assets
 * without an institution, or could not count them; it is the default while it
 * shows. A Save that gives the last one an institution hides it, and the open
 * tab falls back to Yours. [linked],
 * from the page's link, opens a tab that shows; anything else is ignored.
 */
function useSectionTabs(
  state: ManageInstitutionsState,
  split: InstitutionSections,
  linked: string | undefined,
): {
  tabs: TabItem<InstitutionSection>[]
  active: InstitutionSection
  open: (section: InstitutionSection) => void
} {
  const [chosen, setChosen] = useState<InstitutionSection | undefined>(
    isSection(linked) ? linked : undefined,
  )
  // Unknown while the list fails to load: then the tab shows, with no count.
  const missingCount = state.missing?.count
  const showMissing = (missingCount ?? 0) > 0 || Boolean(state.missingError)
  const { own, shared } = split
  const loaded = Boolean(state.catalogue.institutions)
  const tabs: TabItem<InstitutionSection>[] = [
    ...(showMissing
      ? [
          {
            id: "missing" as const,
            label: "Unassigned",
            count: missingCount,
          },
        ]
      : []),
    { id: "yours", label: "Yours", count: loaded ? own.length : undefined },
    {
      id: "shared",
      label: "Shared",
      count: loaded ? shared.length : undefined,
    },
  ]
  const fallback = showMissing ? "missing" : "yours"
  const active = chosen && tabs.some((t) => t.id === chosen) ? chosen : fallback
  return { tabs, active, open: setChosen }
}

/** A change the user is asked to confirm, and why it last failed. */
interface Pending {
  title: string
  message: string
  confirmLabel: string
  loadingLabel: string
  variant: "red" | "blue"
  run: () => Promise<unknown>
  fallback: string
  error?: string
}

/**
 * Institutions in one place, the body of the Custom Assets tab: give the
 * assets without one theirs, and edit the name and country of, merge or
 * delete the user's own. The shared catalogue is read-only unless svc-data
 * marks an entry editable. Picks not yet saved are reported through
 * [onDirtyChange], so the page asks before the tab is left.
 */
export default function ManageInstitutions({
  onDirtyChange,
  section,
}: {
  /** Told how many picks are unsaved, whenever that changes. */
  onDirtyChange?: (count: number) => void
  /** The section the page's link names, as `?section=`; the default otherwise. */
  section?: string
}): React.ReactElement {
  const state = useManageInstitutions()
  const { admin } = usePermissions()
  // Picks live in the hook, not the section, so a switch keeps them.
  const split = institutionSections(state.catalogue.institutions ?? [])
  const tabs = useSectionTabs(state, split, section)
  const { pickCount } = state
  useEffect(() => {
    onDirtyChange?.(pickCount)
  }, [pickCount, onDirtyChange])
  const [pending, setPending] = useState<Pending | null>(null)

  const actions: RowActions = {
    busy: state.changing || state.saving,
    onEdit: (institution, change) =>
      state.attempt(
        () => state.catalogue.update(institution.id, change),
        "Failed to change the institution",
      ),
    onMerge: (source, target) =>
      setPending({
        title: `Merge ${source.name} into ${target.name}?`,
        message: `Your assets held with ${source.name} move to ${target.name}, and ${source.name} is deleted.`,
        confirmLabel: "Merge",
        loadingLabel: "Merging...",
        variant: "blue",
        run: () => state.catalogue.merge(source.id, target.id),
        fallback: "Failed to merge the institution",
      }),
    onDelete: (institution) =>
      setPending({
        title: `Delete ${institution.name}?`,
        message: "Its accounts and funds stay, with no institution.",
        confirmLabel: "Delete",
        loadingLabel: "Deleting...",
        variant: "red",
        run: () => state.catalogue.remove(institution.id),
        fallback: "Failed to delete the institution",
      }),
  }

  // A confirm that failed stays open, with the reason, until cancelled.
  const confirm = async (asked: Pending): Promise<void> => {
    const failure = await state.attempt(asked.run, asked.fallback)
    setPending(failure ? { ...asked, error: failure } : null)
  }

  return (
    <div>
      <p className="mb-4 text-sm text-gray-600">
        {
          "The banks and fund houses your accounts and funds are held with. Update values groups them by institution."
        }
      </p>

      {/* svc-data's list of assets is read first: it decides the default tab. */}
      {!state.missing && !state.missingError ? (
        <Loading />
      ) : (
        <>
          <div className="mb-4">
            <TabBar
              tabs={tabs.tabs}
              active={tabs.active}
              onChange={tabs.open}
              label="Institution sections"
              idPrefix={TABS_ID}
              size="sm"
            />
          </div>
          {tabs.active === "missing" ? (
            <MissingSection state={state} />
          ) : (
            <CatalogueSection
              section={tabs.active}
              split={split}
              state={state}
              admin={admin}
              actions={actions}
            />
          )}
        </>
      )}

      {pending && (
        <ConfirmDialog
          title={pending.title}
          message={pending.message}
          confirmLabel={pending.confirmLabel}
          loadingLabel={pending.loadingLabel}
          isSubmitting={state.changing}
          variant={pending.variant}
          error={pending.error ?? null}
          onConfirm={() => void confirm(pending)}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  )
}
