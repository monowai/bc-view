/** Every user, for administrators. */
export const adminUsersUrl = "/api/admin/users"

/** One user, by SystemUser id: DELETE offboards them. */
export const adminUserUrl = (id: string): string =>
  `${adminUsersUrl}/${encodeURIComponent(id)}`
