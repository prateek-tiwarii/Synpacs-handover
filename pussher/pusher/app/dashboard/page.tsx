'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Sidebar from '@/components/Sidebar';
import FileUpload from '@/components/FileUpload';
import FilePreview from '@/components/FilePreview';
import FileTable from '@/components/FileTable';
import { UploadedFile } from '@/types/file';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Upload } from 'lucide-react';

export default function DashboardPage() {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [selectedFile, setSelectedFile] = useState<UploadedFile | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      router.push('/login');
    }
  }, [isAuthenticated, router]);

  useEffect(() => {
    // Load files from localStorage
    const savedFiles = localStorage.getItem('uploadedFiles');
    if (savedFiles) {
      const parsedFiles = JSON.parse(savedFiles);
      setFiles(parsedFiles.map((f: any) => ({
        ...f,
        uploadDate: new Date(f.uploadDate),
        cloudUploadDate: f.cloudUploadDate ? new Date(f.cloudUploadDate) : undefined
      })));
    }
  }, []);

  const handleFileUpload = (file: UploadedFile) => {
    const updatedFiles = [...files, file];
    setFiles(updatedFiles);
    setSelectedFile(file);
    localStorage.setItem('uploadedFiles', JSON.stringify(updatedFiles));
  };

  const handleDeleteFile = (fileId: string) => {
    const updatedFiles = files.filter((f) => f.id !== fileId);
    setFiles(updatedFiles);
    if (selectedFile?.id === fileId) {
      setSelectedFile(null);
    }
    localStorage.setItem('uploadedFiles', JSON.stringify(updatedFiles));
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
                <h1 className="text-3xl font-bold text-black">My Files</h1>
                <p className="text-gray-500 mt-1">View and manage your uploaded files</p>
              </div>
              <Button 
                onClick={() => router.push('/dashboard/upload')}
                className="bg-black text-white hover:bg-gray-800 gap-2"
              >
                <Upload className="w-4 h-4" />
                Upload Files
              </Button>
            </div>
          </div>

          {/* Main Content Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left Column - Files Table */}
            <div className="lg:col-span-2 space-y-6">
              <div>
                <FileTable
                  files={files}
                  onSelectFile={setSelectedFile}
                  selectedFileId={selectedFile?.id || null}
                />
              </div>
            </div>

            {/* Right Column - Preview */}
            <div className="lg:col-span-1">
              <FilePreview
                files={files}
                selectedFile={selectedFile}
                onSelectFile={setSelectedFile}
                onDeleteFile={handleDeleteFile}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
