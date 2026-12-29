import {
  createApiHandler,
  sanitizePathParam,
} from "@utils/api/createApiHandler"
import { getDataUrl } from "@utils/api/bcConfig"

export default createApiHandler({
  url: (req) =>
    getDataUrl(`/assets/${sanitizePathParam(req.query.id)}/account-number`),
  methods: ["PUT"],
})
