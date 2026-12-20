// A bank, fund house or other provider the user holds accounts and funds with,
// as the caller sees it (svc-data InstitutionView). svc-data orders the list:
// the caller's used ones first; then, when asked for a country, that
// country; then other countries A-Z; within a country by name; no country last.
export interface Institution {
  id: string
  name: string
  shared: boolean // In the catalogue every user picks from; false for the caller's own
  editable: boolean // The caller may rename or delete it
  used: boolean // One of the caller's assets names it
  country: string | null // ISO 3166-1 alpha-2; null on one nobody has placed yet
}

// svc-data GET /institutions
export interface InstitutionsResponse {
  data: Institution[]
}

// svc-data POST /institutions, PATCH /institutions/{id} and
// POST /institutions/{id}/merge (which answers with the one merged into)
export interface InstitutionResponse {
  data: Institution
}

// An asset that can be held with an institution and names none.
export interface AssetWithoutInstitution {
  assetId: string
  code: string
  name: string
  category: string
  currency: string
  country: string | null // ISO alpha-2, svc-data's decision; null when it cannot tell
}

// The caller's assets with no institution, as svc-data counted and listed them.
export interface AssetsWithoutInstitution {
  count: number
  assets: AssetWithoutInstitution[]
}

// svc-data GET /assets/institutions/missing
export interface AssetsWithoutInstitutionResponse {
  data: AssetsWithoutInstitution
}

// One bank account or private mutual fund and when its value was last checked.
// `due` is svc-data's decision; never work it out from `valuedAt` here.
export interface AssetValuation {
  assetId: string
  code: string
  name: string
  category: string // "ACCOUNT" | "MUTUAL FUND" | "POLICY"
  currency: string
  institutionId?: string // Absent when the asset has no institution
  institutionName?: string
  institutionCountry: string | null // The institution's ISO alpha-2; null with none, or none set
  valuedAt?: string // ISO date; absent when the asset was never valued
  due: boolean
  country: string | null // ISO alpha-2, svc-data's decision; null when it cannot tell
  portfolioIds: string[] // The caller's own active portfolios that hold it; never a managed one
  // How svc-data says the new value is taken: VALUE typed on the row, or EDIT,
  // a sum of buckets (CPF) set bucket by bucket in the balance dialog.
  entry: ValuationEntry
}

export type ValuationEntry = "VALUE" | "EDIT"

// What svc-data says needs a fresh value: `dueCount` assets, by a window of
// `staleDays` days (the user's preference, or the server default).
export interface AssetValuations {
  staleDays: number
  dueCount: number
  assets: AssetValuation[]
}

// svc-data GET /assets/valuations and POST /assets/valuations/confirm
export interface AssetValuationsResponse {
  data: AssetValuations
}
