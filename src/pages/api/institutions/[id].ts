import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

// Renames or deletes one of the user's institutions (svc-data).
export default createApiHandler({
  url: (req) =>
    getDataUrl(`/institutions/${sanitizePathParam(req.query.id, "id")}`),
  methods: ["PATCH", "DELETE"],
})
