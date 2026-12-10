import { Activity, LayoutDashboard, Users, Zap, Settings, ClipboardMinus, Search, Database } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { PERMISSIONS, userHasPermission, type PermissionKey } from "@/defaults/permissions"

export interface SidebarTab {
  label: string
  href: string
  icon: LucideIcon
  /** Permission required to show this tab. When absent, the tab is always shown. */
  requires?: PermissionKey
}

// PACS List is the always-visible floor: a user with no permissions sees only this.
const PACS_LIST_TAB: SidebarTab = { label: 'PACS List', href: '/pacs-list', icon: Database }

// Coordinator/staff tabs, each unlocked by a single permission.
const permissionTabs: SidebarTab[] = [
  { label: 'Queue', href: '/dashboard', icon: LayoutDashboard, requires: PERMISSIONS.ASSIGN_CASES },
  { label: 'Manage PACs', href: '/manage-cases', icon: ClipboardMinus, requires: PERMISSIONS.ASSIGN_CASES },
  { label: 'Automation', href: '/automation', icon: Zap, requires: PERMISSIONS.AUTOMATION },
  { label: 'Performance', href: '/performance', icon: Activity, requires: PERMISSIONS.PERFORMANCE },
  { label: 'Manage Users', href: '/manage-users', icon: Users, requires: PERMISSIONS.MANAGE_USERS },
  // Billing tab is intentionally deferred until the page exists.
]

// The doctor's own surface stays role-based so the existing doctor UX isn't regressed.
const doctorBaseTabs: SidebarTab[] = [
  { label: 'Worklist', href: '/dashboard', icon: LayoutDashboard },
  PACS_LIST_TAB,
  { label: 'Research and Audit', href: '/research', icon: Search },
  { label: 'Templates', href: '/viewer-settings', icon: Settings },
]

type TabUser = { role?: string; permissions?: string[] } | null | undefined

/**
 * Build the list of tabs a user should see:
 * - doctors keep their existing worklist/research/templates surface;
 * - everyone else starts from PACS List only;
 * - permission-gated tabs are appended where the user holds the permission.
 * Tabs are de-duplicated by href (e.g. /dashboard as both Worklist and Queue).
 */
export const getVisibleTabs = (user: TabUser): SidebarTab[] => {
  const base: SidebarTab[] = user?.role === 'doctor' ? [...doctorBaseTabs] : [PACS_LIST_TAB]

  const granted = permissionTabs.filter(
    (tab) => tab.requires && userHasPermission(user, tab.requires)
  )

  const seen = new Set<string>()
  return [...base, ...granted].filter((tab) => {
    if (seen.has(tab.href)) return false
    seen.add(tab.href)
    return true
  })
}
