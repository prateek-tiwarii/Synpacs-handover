import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { Auth } from '@/pages/Auth'
import Dashboard from './pages/Dashboard'
import { Automation } from '@/pages/Automation'
import { NotFound } from '@/pages/NotFound'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { RequirePermission } from '@/components/RequirePermission'
import { PERMISSIONS } from '@/defaults/permissions'
import { useAppSelector } from '@/store/hooks'
import './App.css'
import UserCreate from './pages/UserCreate'
import Pacs from './pages/ManagaeCases'
import SinglePatient from './pages/SinglePatient'
import Performance from './pages/Performance'
import Settings from './pages/Settings'
import ViewerSettings from './pages/ViewerSettings'
import Research from './pages/Research'
import PacsList from './pages/PacsList'
import { MainLayout } from '@/components/MainLayout'
import { ViewerLayout } from '@/components/ViewerLayout'
import { ReportLayout } from '@/components/ReportLayout'
import { Toaster } from 'react-hot-toast'
import CaseViewer from './pages/CaseViewer'
import Report from './pages/Report'
import { ThemeApplier } from '@/components/ThemeApplier'


function RootRedirect() {
  const isAuthenticated = useAppSelector((state) => state.auth.isAuthenticated)

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />
  }

  return <Navigate to="/login" replace />
}

function App() {
  return (
    <div className=''>
      <Toaster position="top-right" />
      <Router>
        <ThemeApplier />
        <Routes>
          <Route path="/" element={<RootRedirect />} />

          <Route
            path="/login"
            element={
              <div className="flex flex-col min-h-screen min-w-screen">
                <main className="flex-1">
                  <Auth />
                </main>
              </div>
            }
          />

          {/* Viewer Layout - separate fullscreen layout for case viewer */}
          <Route
            element={
              <ProtectedRoute>
                <ViewerLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/case/:id/viewer" element={<CaseViewer />} />
          </Route>

          {/* Public (unauthenticated) shared viewer — token-gated, read-only */}
          <Route element={<ViewerLayout publicMode />}>
            <Route path="/viewer/shared/:token" element={<CaseViewer />} />
          </Route>

          {/* Report Layout - separate layout for report editor */}
          <Route
            element={
              <ProtectedRoute>
                <ReportLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/case/:id/report" element={<Report />} />
          </Route>

          <Route
            element={
              <ProtectedRoute>
                <MainLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/automation" element={<RequirePermission permission={PERMISSIONS.AUTOMATION}><Automation /></RequirePermission>} />
            <Route path="/automation/:id" element={<RequirePermission permission={PERMISSIONS.AUTOMATION}><Automation /></RequirePermission>} />
            <Route path="/performance" element={<RequirePermission permission={PERMISSIONS.PERFORMANCE}><Performance /></RequirePermission>} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/viewer-settings" element={<ViewerSettings />} />
            <Route path="/research" element={<Research />} />
            <Route path="/pacs-list" element={<PacsList />} />
            <Route path="/manage-users" element={<RequirePermission permission={PERMISSIONS.MANAGE_USERS}><UserCreate /></RequirePermission>} />
            <Route path="/manage-cases" element={<RequirePermission permission={PERMISSIONS.ASSIGN_CASES}><Pacs /></RequirePermission>} />
            <Route path="/patient/:id" element={<SinglePatient />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Router>
    </div>
  )
}

export default App