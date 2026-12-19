/** How an institution is named, and how the picker lists them. */
import type { AssetWithoutInstitution, Institution } from "types/beancounter"
import { countOf, toErrorMessage } from "@lib/formatters"
import { countryName } from "@lib/countries"

/** The Custom Assets tab that holds institutions. */
export const INSTITUTIONS_TAB = "institutions"

/**
 * Where institutions are managed and assets without one are given theirs:
 * the Institutions tab of Custom Assets.
 */
export const INSTITUTIONS_PATH = `/accounts?tab=${INSTITUTIONS_TAB}`

/** Names the choice of no institution. */
export const NO_INSTITUTION = "No institution"

/** A name fit to save: trimmed, or null when nothing is left. */
export const cleanInstitutionName = (name: string): string | null =>
  name.trim() || null

/** Names the heading of institutions nobody has given a country yet. */
export const NO_COUNTRY = "No country"

/** The heading of the ones the user's assets already name. */
export const USED_BY_YOU = "Used by you"

/** One heading of the picker and the institutions under it. */
export interface InstitutionGroup {
  label: string
  institutions: Institution[]
}

/**
 * The picker's headings: the ones the user's assets name, then one per run of
 * neighbours that share a country, named for it. svc-data orders the list, so
 * nothing is sorted here; a country that comes back later starts a new run.
 */
export function institutionGroups(
  institutions: Institution[],
): InstitutionGroup[] {
  const runs: InstitutionGroup[] = []
  let run: InstitutionGroup | undefined
  for (const institution of institutions.filter((i) => !i.used)) {
    if (!run || institution.country !== run.institutions[0].country) {
      const { country } = institution
      run = {
        label: country ? countryName(country) : NO_COUNTRY,
        institutions: [],
      }
      runs.push(run)
    }
    run.institutions.push(institution)
  }
  const used = institutions.filter((i) => i.used)
  return used.length > 0
    ? [{ label: USED_BY_YOU, institutions: used }, ...runs]
    : runs
}

/** Its name with its country's, so two of one name tell apart. */
export const institutionLabel = (institution: Institution): string =>
  institution.country
    ? `${institution.name} · ${countryName(institution.country)}`
    : institution.name

/** How many have no country yet. */
export const needsCountryCount = (institutions: Institution[]): number =>
  institutions.filter((i) => !i.country).length

/** An institution among all of them: the user's own is marked as theirs. */
export const choiceLabel = (institution: Institution): string =>
  institution.shared ? institution.name : `${institution.name} (yours)`

/** The manage page's two lists of institutions. */
export interface InstitutionSections {
  /** The user's own, seen by nobody else. */
  own: Institution[]
  /** The catalogue every user picks from. */
  shared: Institution[]
}

/** The user's own institutions apart from the shared, each in the order sent. */
export const institutionSections = (
  institutions: Institution[],
): InstitutionSections => ({
  own: institutions.filter((i) => !i.shared),
  shared: institutions.filter((i) => i.shared),
})

/** Where [source] can be merged into: every other institution, in the order sent. */
export const mergeTargets = (
  institutions: Institution[],
  source: Institution,
): Institution[] => institutions.filter((i) => i.id !== source.id)

/** Only the user's own institution is merged away, and only if svc-data lets them change it. */
export const canMerge = (institution: Institution): boolean =>
  institution.editable && !institution.shared

/** The institution picked for each asset, by asset id; empty for none picked. */
export type InstitutionPicks = Record<string, string>

export const pickedCount = (picks: InstitutionPicks): number =>
  Object.values(picks).filter(Boolean).length

/** The home task for [count] assets, as svc-data counted them. */
export const needsInstitutionTitle = (count: number): string =>
  `${countOf(count, "asset")} ${count === 1 ? "needs" : "need"} an institution`

export interface AssignResult {
  /** One line per asset that could not be assigned. */
  errors: string[]
  assignedIds: string[]
}

/**
 * Gives each listed asset the institution picked for it, through [assign].
 * It never throws: an asset that fails is reported and the rest still go.
 */
export async function assignInstitutions(
  assets: AssetWithoutInstitution[],
  picks: InstitutionPicks,
  assign: (
    asset: AssetWithoutInstitution,
    institutionId: string,
  ) => Promise<void>,
): Promise<AssignResult> {
  const picked = assets.filter((asset) => picks[asset.assetId])
  const settled = await Promise.allSettled(
    picked.map((asset) => assign(asset, picks[asset.assetId])),
  )
  const result: AssignResult = { errors: [], assignedIds: [] }
  settled.forEach((outcome, index) => {
    const asset = picked[index]
    if (outcome.status === "fulfilled") result.assignedIds.push(asset.assetId)
    else
      result.errors.push(
        `${asset.name}: ${toErrorMessage(outcome.reason, "could not be saved")}`,
      )
  })
  return result
}
