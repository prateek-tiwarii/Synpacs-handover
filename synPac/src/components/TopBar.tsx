import { Bell, User, RefreshCw, Trash2, ChevronDown, ChevronUp, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Badge } from '@/components/ui/badge'
import { Link } from 'react-router-dom'
import { useUser } from '@/hooks/useUser'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useState, useEffect, useRef } from "react"

import { getVisibleTabs } from '@/defaults/sidebarDefaults'
import { useLocation } from "react-router-dom"
import { useAppDispatch } from '@/store/hooks'
import { logout } from '@/store/authSlice'
import { useNotifications } from '@/hooks/useNotifications'

// Robust timestamp formatter: relative for the last day ("Just now", "5m ago",
// "3h ago"), absolute date + time beyond that, and a safe fallback if the
// server/socket payload ever sends a missing or unparseable date.
function formatNotifTime(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''

  const diffMs = Date.now() - d.getTime()
  const diffMin = Math.floor(diffMs / 60000)

  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`

  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`

  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function TopBar() {
  const { user } = useUser()
  const dispatch = useAppDispatch()
  const {
    notifications,
    allNotifications,
    unreadCount,
    unseenCount,
    showAll,
    setShowAll,
    markAsRead,
    markAllAsSeen,
    markAllAsRead,
    removeNotification,
    clearAll,
  } = useNotifications()
  const [notifOpen, setNotifOpen] = useState(false)
  const notifTriggerRef = useRef<HTMLButtonElement>(null)

  // Mark all as seen when dropdown opens
  useEffect(() => {
    if (notifOpen && unseenCount > 0) {
      markAllAsSeen()
    }
  }, [notifOpen, unseenCount, markAllAsSeen])

  const handleLogout = () => {
    dispatch(logout())
  }
  const location = useLocation()
  const [activeTab, setActiveTab] = useState(location.pathname)

  // Update activeTab when route changes
  useEffect(() => {
    setActiveTab(location.pathname)
  }, [location.pathname])


  const formatRole = (role?: string) => {
    if (!role) return 'User'
    return role.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
  }

  return (
    <header className="fixed top-0 w-full h-16 bg-white border-b border-gray-200 z-40 flex items-center justify-between px-6">
      {/* Logo */}
      <Link to="/dashboard" className="flex items-center gap-3 shrink-0">
        <div className="w-10 h-10 bg-black rounded-lg flex items-center justify-center">
          <span className="text-white font-bold text-lg">S</span>
        </div>
        <span className="text-xl font-bold text-gray-900">SynPACS</span>
      </Link>

      <div className='flex gap-4'>
        {getVisibleTabs(user).map((item) => (
          <Link
            key={item.href}
            to={item.href}
            className={`flex items-center gap-2 px-2 py-2 rounded-lg transition-all ${activeTab === item.href
              ? 'bg-black text-white shadow-sm'
              : 'text-gray-700 hover:bg-gray-100'
              }`}
            title={item.label}
          >
            <item.icon className="h-4 w-4 shrink-0" />
            <span className="text-xs font-medium">{item.label}</span>
          </Link>
        ))}
      </div>

      {/* Right Side Icons */}
      <div className="flex items-center gap-2 shrink-0">

        <div className='flex items-center gap-2'>
          {/* Refresh Button */}
          <Button
            variant="outline"
            size="icon"
            onClick={() => window.location.reload()}
            className="bg-white border-gray-300 hover:bg-gray-50 text-gray-700"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>

          <Popover open={notifOpen} onOpenChange={setNotifOpen}>
            <PopoverTrigger asChild>
              <Button
                ref={notifTriggerRef}
                variant="outline"
                size="icon"
                className="relative bg-white border-gray-300 hover:bg-gray-50 text-gray-700"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-xs rounded-full flex items-center justify-center font-medium">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="w-96 p-0 overflow-hidden bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 shadow-lg"
            >
              <div className="flex items-center justify-between px-3 py-2.5 border-b border-gray-200 dark:border-neutral-800 bg-gray-50 dark:bg-neutral-950">
                <p className="font-semibold text-sm text-gray-900 dark:text-gray-100">Notifications</p>
                <div className="flex items-center gap-1">
                  {unreadCount > 0 && (
                    <button
                      onClick={markAllAsRead}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 px-2 py-1 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                      title="Mark all as read"
                    >
                      Mark all read
                    </button>
                  )}
                  {allNotifications.length > 0 && (
                    <button
                      onClick={clearAll}
                      className="p-1.5 rounded text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                      title="Clear all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="max-h-[400px] overflow-y-auto divide-y divide-gray-100 dark:divide-neutral-800">
                {notifications.length === 0 ? (
                  <div className="p-8 text-center text-gray-500 dark:text-gray-400">
                    <Bell className="w-8 h-8 mx-auto mb-2 text-gray-300 dark:text-neutral-700" />
                    <p className="text-sm">No notifications</p>
                  </div>
                ) : (
                  <>
                    {notifications.map((notification) => (
                      <div
                        key={notification.id}
                        onClick={() => markAsRead(notification.id)}
                        className={`group relative px-3 py-2.5 cursor-pointer transition-colors ${!notification.read
                            ? 'bg-blue-50/60 dark:bg-blue-950/30 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                            : 'hover:bg-gray-50 dark:hover:bg-neutral-800/60'
                          }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${!notification.read
                              ? 'bg-blue-500'
                              : 'bg-gray-300 dark:bg-neutral-600'
                            }`} />
                          <div className="flex-1 min-w-0 pr-5">
                            <p className={`text-sm font-medium truncate ${!notification.read
                                ? 'text-gray-900 dark:text-gray-50'
                                : 'text-gray-600 dark:text-gray-400'
                              }`}>
                              {notification.title}
                            </p>
                            {notification.message && (
                              <p className="text-xs text-gray-600 dark:text-gray-400 mt-0.5 line-clamp-2">
                                {notification.message}
                              </p>
                            )}
                            <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1">
                              {formatNotifTime(notification.createdAt)}
                            </p>
                          </div>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            removeNotification(notification.id)
                          }}
                          className="absolute top-2 right-2 p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                          title="Remove notification"
                          aria-label="Remove notification"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    {allNotifications.length > 10 && (
                      <button
                        onClick={() => setShowAll(!showAll)}
                        className="w-full py-2 text-xs text-blue-600 dark:text-blue-400 hover:bg-gray-50 dark:hover:bg-neutral-800/60 flex items-center justify-center gap-1 transition-colors"
                      >
                        {showAll ? (
                          <><ChevronUp className="w-3 h-3" /> Show less</>
                        ) : (
                          <><ChevronDown className="w-3 h-3" /> Show all ({allNotifications.length})</>
                        )}
                      </button>
                    )}
                  </>
                )}
              </div>
            </PopoverContent>
          </Popover>

          {/* Profile */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="bg-white border-gray-300 hover:bg-gray-50 text-gray-700 rounded-full"
              >
                <User className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <div className="p-3 border-b">
                <div className="flex flex-col  mb-1">
                  <p className="font-semibold text-sm whitespace-nowrap">{user?.full_name || 'Guest'}</p>
                  <Badge variant="info" className="text-[10px] px-2 py-0 whitespace-nowrap w-fit">
                    {formatRole(user?.role)}
                  </Badge>
                </div>
                <p className="text-xs text-gray-500">{user?.email || 'guest@synpac.com'}</p>
              </div>
              <DropdownMenuItem className="cursor-pointer" asChild>
                <Link to="/settings">Profile</Link>
              </DropdownMenuItem>
              <DropdownMenuItem className="cursor-pointer text-red-600" onClick={handleLogout}>Logout</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}
