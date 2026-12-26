export const WAGE_PDF_ADMIN_ROLES = Object.freeze(['super_admin', 'seaspan_admin']);

/** @param {readonly string[] | null | undefined} roles */
export function hasWagePdfAdminRole(roles) {
  return Boolean(roles && WAGE_PDF_ADMIN_ROLES.some((adminRole) => roles.includes(adminRole)));
}
