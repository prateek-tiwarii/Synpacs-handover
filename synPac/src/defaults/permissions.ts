// Canonical per-user RBAC permission keys.
//
// IMPORTANT: keep this file in sync with the backend copy at
// backend/src/config/permission.ts (PERMISSIONS / DEFAULT_PERMISSIONS_BY_ROLE).
// Frontend and backend are separate packages, so the constant is intentionally
// duplicated rather than imported.

export const PERMISSIONS = {
  ASSIGN_CASES: 'ASSIGN_CASES',
  AUTOMATION: 'AUTOMATION',
  PERFORMANCE: 'PERFORMANCE',
  MANAGE_USERS: 'MANAGE_USERS',
  BILLING: 'BILLING',
  ADD_HISTORY_UPLOAD_DOCS: 'ADD_HISTORY_UPLOAD_DOCS',
  EDIT_REPORT: 'EDIT_REPORT',
  SIGN_OFF: 'SIGN_OFF',
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

// Catalog rendered as the checkbox group on the create/edit-user screen.
// Wording follows the client's permission spec.
export const PERMISSION_CATALOG: Array<{
  key: PermissionKey;
  label: string;
  description: string;
}> = [
  {
    key: PERMISSIONS.ASSIGN_CASES,
    label: 'Assign Cases',
    description: 'Access the Queue tab and assign cases to doctors.',
  },
  {
    key: PERMISSIONS.AUTOMATION,
    label: 'Automation',
    description: 'Access the Automation tab to create and manage automation rules.',
  },
  {
    key: PERMISSIONS.PERFORMANCE,
    label: 'Performance',
    description: 'Access the Performance tab and reporting metrics.',
  },
  {
    key: PERMISSIONS.MANAGE_USERS,
    label: 'Add Doctors / Coordinator',
    description: 'Access the Manage Users tab to add and manage users.',
  },
  {
    key: PERMISSIONS.BILLING,
    label: 'Billing Page Access',
    description: 'Access the Billing page (coming soon).',
  },
  {
    key: PERMISSIONS.ADD_HISTORY_UPLOAD_DOCS,
    label: 'Add History & Upload Documents',
    description:
      'Enter clinical history and upload supporting files such as prescriptions, prior reports, or referral documents.',
  },
  {
    key: PERMISSIONS.EDIT_REPORT,
    label: 'Edit Report / Add Addendum / Recent Details',
    description:
      'Modify report content, append addendums, or update recent findings/details in an existing report.',
  },
  {
    key: PERMISSIONS.SIGN_OFF,
    label: 'Sign-Off Cases',
    description: "Sign off cases (e.g. a typist signing off on a doctor's behalf).",
  },
];

// Default permissions seeded when a role is chosen in the create/edit form.
// super_coordinator is granted everything but also bypasses checks entirely.
export const DEFAULT_PERMISSIONS_BY_ROLE: Record<string, PermissionKey[]> = {
  super_coordinator: [
    PERMISSIONS.ASSIGN_CASES,
    PERMISSIONS.AUTOMATION,
    PERMISSIONS.PERFORMANCE,
    PERMISSIONS.MANAGE_USERS,
    PERMISSIONS.BILLING,
    PERMISSIONS.ADD_HISTORY_UPLOAD_DOCS,
    PERMISSIONS.EDIT_REPORT,
    PERMISSIONS.SIGN_OFF,
  ],
  coordinator: [
    PERMISSIONS.ASSIGN_CASES,
    PERMISSIONS.AUTOMATION,
    PERMISSIONS.PERFORMANCE,
    PERMISSIONS.MANAGE_USERS,
    PERMISSIONS.ADD_HISTORY_UPLOAD_DOCS,
  ],
  // MANAGE_USERS is intentionally omitted for admin — user management stays
  // coordinator/super_coordinator only on the backend.
  admin: [
    PERMISSIONS.ASSIGN_CASES,
    PERMISSIONS.AUTOMATION,
    PERMISSIONS.PERFORMANCE,
    PERMISSIONS.ADD_HISTORY_UPLOAD_DOCS,
  ],
  doctor: [PERMISSIONS.EDIT_REPORT, PERMISSIONS.SIGN_OFF],
  typist: [PERMISSIONS.EDIT_REPORT, PERMISSIONS.SIGN_OFF],
  technician: [PERMISSIONS.ADD_HISTORY_UPLOAD_DOCS],
  frontdesk: [PERMISSIONS.ADD_HISTORY_UPLOAD_DOCS],
  billing: [PERMISSIONS.BILLING],
  referring_doctor: [],
  accounts: [],
};

export const getDefaultPermissions = (role?: string): PermissionKey[] =>
  (role && DEFAULT_PERMISSIONS_BY_ROLE[role]) || [];

/**
 * Resolve a user's effective permissions. An explicit `permissions` array is the
 * source of truth; legacy users without one fall back to role defaults.
 */
export const getEffectivePermissions = (user?: {
  role?: string;
  permissions?: string[];
} | null): string[] => {
  if (!user) return [];
  if (Array.isArray(user.permissions)) return user.permissions;
  return getDefaultPermissions(user.role);
};

/**
 * Whether the user holds a permission. super_coordinator always passes.
 */
export const userHasPermission = (
  user: { role?: string; permissions?: string[] } | null | undefined,
  permission: PermissionKey,
): boolean => {
  if (!user) return false;
  if (user.role === 'super_coordinator') return true;
  return getEffectivePermissions(user).includes(permission);
};
