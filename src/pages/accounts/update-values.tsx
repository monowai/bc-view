import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import UpdateValues from "@components/features/accounts/UpdateValues"

export default withPageAuthRequired(UpdateValues)
