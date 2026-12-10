import { useEffect, useRef } from 'react'
import { apiService } from '@/lib/api'

interface Options {
  enabled: boolean
  intervalMs?: number
}

const DEFAULT_INTERVAL_MS = 30_000

/**
 * Heartbeat loop for presence tracking.
 *
 * - Pings the server immediately on mount (when enabled + visible) and every
 *   `intervalMs` thereafter.
 * - Pauses while the tab is hidden so idle tabs don't spoof "online".
 * - On tab close / pagehide, sends a best-effort offline signal with
 *   `keepalive` fetch. If the browser drops it, the server-side reaper will
 *   close the session after the grace window.
 */
export const usePresenceHeartbeat = ({ enabled, intervalMs = DEFAULT_INTERVAL_MS }: Options) => {
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled

  useEffect(() => {
    if (!enabled) return

    let cancelled = false

    const sendHeartbeat = async () => {
      if (cancelled) return
      if (document.visibilityState !== 'visible') return
      try {
        await apiService.heartbeat()
      } catch (err) {
        // Swallow — next tick will retry. 401 is handled by apiService.request.
        console.debug('[presence] heartbeat failed', err)
      }
    }

    const startInterval = () => {
      if (timerRef.current) return
      timerRef.current = setInterval(sendHeartbeat, intervalMs)
    }

    const stopInterval = () => {
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat()
        startInterval()
      } else {
        stopInterval()
      }
    }

    const handleUnload = () => {
      apiService.markOfflineBeacon()
    }

    // Kick off immediately if visible.
    if (document.visibilityState === 'visible') {
      sendHeartbeat()
      startInterval()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', handleUnload)
    window.addEventListener('beforeunload', handleUnload)

    return () => {
      cancelled = true
      stopInterval()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', handleUnload)
      window.removeEventListener('beforeunload', handleUnload)
    }
  }, [enabled, intervalMs])
}

export default usePresenceHeartbeat
