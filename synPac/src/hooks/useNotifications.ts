import { useState, useEffect, useCallback, useRef } from 'react'
import toast from 'react-hot-toast'
import {
  notificationsApi,
  getNotificationSocket,
  type ServerNotification,
} from '@/lib/notificationsClient'

// UI shape kept compatible with the previous localStorage-based hook so
// TopBar.tsx and any other consumers don't have to change.
export interface Notification {
  id: string
  type: ServerNotification['type'] | 'general'
  title: string
  message: string
  caseId?: string
  patientName?: string
  createdAt: string
  read: boolean
  seen: boolean
}

const NOTIFICATIONS_TO_SHOW = 10

const toUi = (n: ServerNotification): Notification => ({
  id: n._id,
  type: n.type,
  title: n.title,
  message: n.body,
  caseId: n.data?.case_id,
  patientName: n.data?.patient_name,
  createdAt: n.createdAt,
  read: n.read,
  seen: n.read, // server has no separate "seen" concept; treat read as seen
})

export function useNotifications() {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [showAll, setShowAll] = useState(false)
  const seenIds = useRef<Set<string>>(new Set())

  // Initial fetch + Socket.io subscription.
  useEffect(() => {
    let cancelled = false

    notificationsApi
      .list({ limit: 50 })
      .then((res) => {
        if (cancelled) return
        const items = res.data.map(toUi)
        seenIds.current = new Set(items.map((n) => n.id))
        setNotifications(items)
      })
      .catch((err) => {
        // Don't toast on initial load failure — could be unauthenticated
        // (e.g. on /login) which is fine.
        console.error('[notifications] failed to load:', err)
      })

    const socket = getNotificationSocket()
    if (!socket) return

    const onNew = (n: ServerNotification) => {
      // Guard against double-delivery from queue retries.
      if (seenIds.current.has(n._id)) return
      seenIds.current.add(n._id)

      const ui = toUi(n)
      setNotifications((prev) => [ui, ...prev])
      toast(ui.title, { icon: '🔔', duration: 5000 })
    }

    socket.on('notification:new', onNew)
    return () => {
      cancelled = true
      socket.off('notification:new', onNew)
    }
  }, [])

  const markAsRead = useCallback(async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true, seen: true } : n))
    )
    try {
      await notificationsApi.markRead(id)
    } catch (err) {
      console.error('[notifications] markRead failed:', err)
    }
  }, [])

  const markAllAsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true, seen: true })))
    try {
      await notificationsApi.markAllRead()
    } catch (err) {
      console.error('[notifications] markAllRead failed:', err)
    }
  }, [])

  // "Seen" state isn't tracked server-side; we mirror it in local state only
  // so the existing TopBar dropdown UX (clear-on-open badge) keeps working.
  const markAsSeen = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, seen: true } : n)))
  }, [])

  const markAllAsSeen = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, seen: true })))
  }, [])

  const removeNotification = useCallback(async (id: string) => {
    // Optimistic: drop it from the UI immediately, then delete server-side.
    setNotifications((prev) => prev.filter((n) => n.id !== id))
    seenIds.current.delete(id)
    try {
      await notificationsApi.remove(id)
    } catch (err) {
      console.error('[notifications] delete failed:', err)
    }
  }, [])

  const clearAll = useCallback(async () => {
    setNotifications([])
    seenIds.current = new Set()
    try {
      await notificationsApi.clearAll()
    } catch (err) {
      console.error('[notifications] clearAll failed:', err)
    }
  }, [])

  const unreadCount = notifications.filter((n) => !n.read).length
  const unseenCount = notifications.filter((n) => !n.seen).length

  const displayedNotifications = showAll
    ? notifications
    : notifications.slice(0, NOTIFICATIONS_TO_SHOW)

  return {
    notifications: displayedNotifications,
    allNotifications: notifications,
    unreadCount,
    unseenCount,
    showAll,
    setShowAll,
    // Legacy no-op: callers used to push synthetic local notifications, but real
    // notifications now arrive via Socket.io from the backend. Accept any arg for
    // backwards compatibility with existing call sites.
    addNotification: (_n?: unknown) => {},
    markAsRead,
    markAsSeen,
    markAllAsSeen,
    markAllAsRead,
    removeNotification,
    clearAll,
  }
}
