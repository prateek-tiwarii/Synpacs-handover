import { Templates } from '@/components/viewerSettings/Templates'
import { FileText } from 'lucide-react'

const ViewerSettings = () => {
  return (
    <div className="p-8 mx-auto max-w-7xl">
      {/* Page Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="p-2 bg-primary/10 rounded-lg">
            <FileText className="h-6 w-6 text-primary" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Report Templates</h1>
        </div>
        <p className="text-gray-500 ml-11">Manage and organize your radiology report templates</p>
      </div>

      {/* Content Area */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200/60 min-h-[700px]">
        <Templates />
      </div>
    </div>
  )
}

export default ViewerSettings
