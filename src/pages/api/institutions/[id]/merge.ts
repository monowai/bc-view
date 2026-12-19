import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

// Moves the caller's assets from this institution to the posted `into`, and
// deletes this one (svc-data); replies with the one merged into.
export default createApiHandler({
  url: (req) =>
    getDataUrl(`/institutions/${sanitizePathParam(req.query.id, "id")}/merge`),
  methods: ["POST"],
})
