import { io, type Socket } from 'socket.io-client'
import { getCookie } from './cookies'

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'

export interface ServerNotification {
  _id: string
  type: 'case_assigned' | 'report_submitted' | 'report_signed_off'
  title: string
  body: string
  data?: Record<string, any>
  read: boolean
  createdAt: string
}

const authHeaders = (): Record<string, string> => {
  const token = getCookie('jwt')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export const notificationsApi = {
  list: async (params: { page?: number; limit?: number; unread?: boolean } = {}) => {
    const qs = new URLSearchParams()
    if (params.page) qs.set('page', String(params.page))
    if (params.limit) qs.set('limit', String(params.limit))
    if (params.unread) qs.set('unread', 'true')
    const url = `${API_BASE_URL}/api/v1/notifications${qs.toString() ? `?${qs}` : ''}`

    const res = await fetch(url, { headers: { ...authHeaders() } })
    if (!res.ok) throw new Error(`Failed to load notifications: ${res.status}`)
    return res.json() as Promise<{
      success: boolean
      data: ServerNotification[]
      unread_count: number
      pagination: { page: number; limit: number; total: number; totalPages: number }
    }>
  },

  markRead: async (id: string) => {
    const res = await fetch(`${API_BASE_URL}/api/v1/notifications/${id}/read`, {
      method: 'POST',
      headers: { ...authHeaders() },
    })
    if (!res.ok) throw new Error(`Failed to mark read: ${res.status}`)
    return res.json()
  },

  markAllRead: async () => {
    const res = await fetch(`${API_BASE_URL}/api/v1/notifications/read-all`, {
      method: 'POST',
      headers: { ...authHeaders() },
    })
    if (!res.ok) throw new Error(`Failed to mark all read: ${res.status}`)
    return res.json()
  },

  remove: async (id: string) => {
    const res = await fetch(`${API_BASE_URL}/api/v1/notifications/${id}`, {
      method: 'DELETE',
      headers: { ...authHeaders() },
    })
    if (!res.ok) throw new Error(`Failed to delete notification: ${res.status}`)
    return res.json()
  },

  clearAll: async () => {
    const res = await fetch(`${API_BASE_URL}/api/v1/notifications`, {
      method: 'DELETE',
      headers: { ...authHeaders() },
    })
    if (!res.ok) throw new Error(`Failed to clear notifications: ${res.status}`)
    return res.json()
  },
}

let socket: Socket | null = null

// Open one socket per session and reuse it. Reconnects automatically.
export const getNotificationSocket = (): Socket | null => {
  const token = getCookie('jwt')
  if (!token) return null

  if (socket && socket.connected) return socket
  if (socket) {
    socket.disconnect()
    socket = null
  }

  socket = io(API_BASE_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  })

  return socket
}

export const closeNotificationSocket = () => {
  if (socket) {
    socket.disconnect()
    socket = null
  }
}
