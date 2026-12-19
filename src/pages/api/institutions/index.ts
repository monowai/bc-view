import { createApiHandler } from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

// The signed-in user's institutions (svc-data). GET takes an optional
// assetId, which puts that asset's country first; nothing else is passed on.
export default createApiHandler({
  url: (req) => {
    const { assetId } = req.query
    return typeof assetId === "string" && assetId
      ? `${getDataUrl("/institutions")}?${new URLSearchParams({ assetId })}`
      : getDataUrl("/institutions")
  },
  methods: ["GET", "POST"],
})
