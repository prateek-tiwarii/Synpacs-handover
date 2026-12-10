'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Sidebar from '@/components/Sidebar';
import FileUpload from '@/components/FileUpload';
import { UploadedFile } from '@/types/file';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Cloud, Save } from 'lucide-react';

export default function UploadPage() {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const [currentFiles, setCurrentFiles] = useState<UploadedFile[]>([]);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) {
      router.push('/login');
    }
  }, [isAuthenticated, router]);

  const handleFileUpload = (file: UploadedFile) => {
    setCurrentFiles((prev) => [...prev, file]);
  };

  const handleUploadToCloud = async () => {
    if (currentFiles.length === 0) return;
    
    setIsUploading(true);
    
    // Simulate cloud upload
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    // Save to localStorage
    const existingFiles = localStorage.getItem('uploadedFiles');
    const allFiles = existingFiles ? JSON.parse(existingFiles) : [];
    
    // Add new files with cloud status
    const filesWithCloudStatus = currentFiles.map(file => ({
      ...file,
      uploadedToCloud: true,
      cloudUploadDate: new Date().toISOString()
    }));
    
    localStorage.setItem('uploadedFiles', JSON.stringify([...allFiles, ...filesWithCloudStatus]));
    
    setIsUploading(false);
    
    // Redirect to dashboard
    router.push('/dashboard');
  };

  const handleSaveDraft = () => {
    // Save as draft to localStorage
    localStorage.setItem('draftFiles', JSON.stringify(currentFiles));
    alert('Draft saved successfully!');
  };

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="flex min-h-screen bg-white">
      <Sidebar />
      
      <div className="flex-1 p-8">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <div className="mb-8">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-3xl font-bold text-black">Upload Files</h1>
                <p className="text-gray-500 mt-1">Upload files and folders to the cloud</p>
              </div>
              <div className="flex gap-3">
                <Button
                  onClick={handleSaveDraft}
                  variant="outline"
                  className="gap-2"
                  disabled={currentFiles.length === 0}
                >
                  <Save className="w-4 h-4" />
                  Save Draft
                </Button>
                <Button
                  onClick={handleUploadToCloud}
                  className="bg-black text-white hover:bg-gray-800 gap-2"
                  disabled={currentFiles.length === 0 || isUploading}
                >
                  <Cloud className="w-4 h-4" />
                  {isUploading ? 'Uploading...' : 'Upload to Cloud'}
                </Button>
              </div>
            </div>
          </div>

          {/* Upload Section */}
          <Card className="border-gray-200 shadow-sm p-6 mb-6">
            <FileUpload onFileUpload={handleFileUpload} />
          </Card>

          {/* Current Upload Summary */}
          {currentFiles.length > 0 && (
            <Card className="border-gray-200 shadow-sm p-6">
              <h2 className="text-lg font-semibold mb-4">Current Upload ({currentFiles.length} items)</h2>
              <div className="space-y-2">
                {currentFiles.map((file) => (
                  <div
                    key={file.id}
                    className="flex items-center justify-between py-2 px-3 bg-gray-50 rounded border border-gray-200"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{file.name}</span>
                      {file.isFolder && (
                        <span className="text-xs bg-gray-200 px-2 py-0.5 rounded">Folder</span>
                      )}
                    </div>
                    <span className="text-xs text-gray-500">{file.path}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
