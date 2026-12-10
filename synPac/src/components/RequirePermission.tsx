import { Navigate } from 'react-router-dom'
import { useUser } from '@/hooks/useUser'
import { userHasPermission, type PermissionKey } from '@/defaults/permissions'

interface RequirePermissionProps {
  permission: PermissionKey
  children: React.ReactNode
}

/**
 * Route-level guard. Redirects to the always-available PACS List when the user
 * lacks the required permission. Renders nothing until the user has loaded so we
 * never redirect on a stale/empty auth state (e.g. right after a hard refresh).
 */
export function RequirePermission({ permission, children }: RequirePermissionProps) {
  const { user, loading } = useUser()

  if (loading || !user) return null
  if (!userHasPermission(user, permission)) return <Navigate to="/pacs-list" replace />

  return <>{children}</>
}
