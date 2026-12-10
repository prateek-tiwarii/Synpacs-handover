import { useMemo } from 'react'
import { useUser } from '@/hooks/useUser'
import {
  getEffectivePermissions,
  userHasPermission,
  type PermissionKey,
} from '@/defaults/permissions'

/**
 * Resolves the current user's effective permissions and exposes a `hasPermission`
 * helper used to gate tabs and action-level UI. super_coordinator implicitly
 * passes every check; legacy users without a stored `permissions` array fall back
 * to their role defaults.
 */
export const usePermissions = () => {
  const { user } = useUser()

  const permissions = useMemo(() => getEffectivePermissions(user), [user])

  const hasPermission = (permission: PermissionKey) => userHasPermission(user, permission)

  return { permissions, hasPermission }
}
