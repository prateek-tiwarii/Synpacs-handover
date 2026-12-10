import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useAppSelector } from '@/store/hooks'

const isViewerRoute = (pathname: string) => {
  if (pathname.startsWith('/viewer/')) return true
  if (pathname.startsWith('/case/') && pathname.endsWith('/viewer')) return true
  return false
}

export function ThemeApplier() {
  const theme = useAppSelector((state) => state.theme.theme)
  const location = useLocation()
  const viewer = isViewerRoute(location.pathname)

  useEffect(() => {
    const root = document.documentElement
    const wantDark = !viewer && theme === 'dark'
    root.classList.toggle('dark', wantDark)
    root.style.colorScheme = wantDark ? 'dark' : 'light'
  }, [theme, viewer])

  return null
}
