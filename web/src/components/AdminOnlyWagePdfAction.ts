import { createElement, Fragment, type ReactNode } from 'react';
import { hasWagePdfAdminRole } from '../lib/wage-pdf-permissions.js';

type Props = { roles: readonly string[] | null | undefined; children: ReactNode };

/** Renders PDF export actions only for the two authenticated administrator roles. */
export default function AdminOnlyWagePdfAction({ roles, children }: Props) {
  if (!hasWagePdfAdminRole(roles)) return null;
  return createElement(Fragment, null, children);
}
