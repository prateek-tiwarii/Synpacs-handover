import { Outlet } from 'react-router-dom'
import { TopBar } from './TopBar'
import { useUser } from '@/hooks/useUser'
import { usePresenceHeartbeat } from '@/hooks/usePresenceHeartbeat'

export function MainLayout() {
    const { user } = useUser()
    usePresenceHeartbeat({ enabled: user?.role === 'doctor' })

    return (
        <div className="min-h-screen bg-gray-50">
            {/* Top Bar */}
            <TopBar />

            {/* Sidebar */}
            <div className="flex w-full">
                {/* <Sidebar isCollapsed={isCollapsed} toggleSidebar={() => setIsCollapsed(!isCollapsed)} /> */}

                {/* Main Content Area */}
                <main className={`pt-16 transition-all duration-300 w-full`}>
                    <Outlet />
                </main>
            </div>
        </div>
    )
}
