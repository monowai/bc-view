import { withPageAuthRequired } from "@auth0/nextjs-auth0/client"
import ManageInstitutions from "@components/features/accounts/ManageInstitutions"

export default withPageAuthRequired(ManageInstitutions)
