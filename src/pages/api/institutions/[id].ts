import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

// Changes the name or country of one of the user's institutions, or deletes it (svc-data).
export default createApiHandler({
  url: (req) =>
    getDataUrl(`/institutions/${sanitizePathParam(req.query.id, "id")}`),
  methods: ["PATCH", "DELETE"],
})
