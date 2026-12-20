import {
  AssetWithoutInstitution,
  AssetsWithoutInstitution,
  AssetsWithoutInstitutionResponse,
  AssetValuation,
  AssetValuations,
  AssetValuationsResponse,
  Institution,
  InstitutionResponse,
  InstitutionsResponse,
} from "types/beancounter"

/** The caller's own portfolio that holds the fixture assets. */
export const OWN_PORTFOLIO_ID = "pf-core"

/**
 * An institution, as svc-data's `/institutions` sends one (`InstitutionView`):
 * by default the caller's own, which they may change, named by none of their assets.
 */
export function makeInstitution(
  overrides: Partial<Institution> = {},
): Institution {
  return {
    id: "i1",
    name: "Example Bank",
    shared: false,
    editable: true,
    used: false,
    country: "SG",
    ...overrides,
  }
}

/** svc-data `GET /institutions`, in its `data` envelope. */
export function makeInstitutionsResponse(
  institutions: Institution[] = [makeInstitution()],
): InstitutionsResponse {
  return { data: institutions }
}

/** svc-data `POST /institutions` and `PATCH /institutions/{id}`. */
export function makeInstitutionResponse(
  overrides: Partial<Institution> = {},
): InstitutionResponse {
  return { data: makeInstitution(overrides) }
}

/**
 * A bank account that is due, held with an institution. svc-data leaves out
 * `institutionId`, `institutionName` and `valuedAt` when they are unset: see
 * {@link makeUnplacedValuation}.
 */
export function makeAssetValuation(
  overrides: Partial<AssetValuation> = {},
): AssetValuation {
  return {
    assetId: "a1",
    code: "SAVINGS",
    name: "Everyday savings",
    category: "ACCOUNT",
    currency: "SGD",
    institutionId: "i1",
    institutionName: "Example Bank",
    institutionCountry: "SG",
    valuedAt: "2026-11-01",
    due: true,
    country: "SG",
    portfolioIds: [OWN_PORTFOLIO_ID],
    entry: "VALUE",
    ...overrides,
  }
}

/**
 * A private fund with no institution that was never valued, and no country
 * svc-data could tell: no optional field.
 */
export function makeUnplacedValuation(
  overrides: Partial<AssetValuation> = {},
): AssetValuation {
  return {
    assetId: "a2",
    code: "FUNDX",
    name: "Example fund",
    category: "MUTUAL FUND",
    currency: "USD",
    due: true,
    institutionCountry: null,
    country: null,
    portfolioIds: [OWN_PORTFOLIO_ID],
    entry: "VALUE",
    ...overrides,
  }
}

/** The body of svc-data `GET /assets/valuations`, without its envelope. */
export function makeAssetValuations(
  overrides: Partial<AssetValuations> = {},
): AssetValuations {
  return {
    staleDays: 30,
    dueCount: 2,
    assets: [makeAssetValuation(), makeUnplacedValuation()],
    ...overrides,
  }
}

/** svc-data `GET /assets/valuations` and `POST /assets/valuations/confirm`. */
export function makeAssetValuationsResponse(
  overrides: Partial<AssetValuations> = {},
): AssetValuationsResponse {
  return { data: makeAssetValuations(overrides) }
}

/** A bank account svc-data lists as having no institution. */
export function makeAssetWithoutInstitution(
  overrides: Partial<AssetWithoutInstitution> = {},
): AssetWithoutInstitution {
  return {
    assetId: "a1",
    code: "SAVINGS",
    name: "Everyday savings",
    category: "ACCOUNT",
    currency: "SGD",
    country: "SG",
    ...overrides,
  }
}

/** The body of svc-data `GET /assets/institutions/missing`, without its envelope. */
export function makeAssetsWithoutInstitution(
  assets: AssetWithoutInstitution[] = [makeAssetWithoutInstitution()],
): AssetsWithoutInstitution {
  return { count: assets.length, assets }
}

/** svc-data `GET /assets/institutions/missing`. */
export function makeAssetsWithoutInstitutionResponse(
  assets?: AssetWithoutInstitution[],
): AssetsWithoutInstitutionResponse {
  return { data: makeAssetsWithoutInstitution(assets) }
}
