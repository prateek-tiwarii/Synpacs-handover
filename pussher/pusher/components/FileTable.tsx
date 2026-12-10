'use client';

import { UploadedFile } from '@/types/file';
import { Folder, File, ChevronRight, Home } from 'lucide-react';
import { Button } from './ui/button';

interface FileTableProps {
  files: UploadedFile[];
  onSelectFile: (file: UploadedFile) => void;
  selectedFileId: string | null;
}

export default function FileTable({ files, onSelectFile, selectedFileId }: FileTableProps) {
  const [currentPath, setCurrentPath] = React.useState<string[]>([]);
  
  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return 'N/A';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  };

  const formatDate = (date: Date) => {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }).format(new Date(date));
  };

  // Get current directory files
  const getCurrentFiles = () => {
    const currentPathStr = currentPath.join('/');
    return files.filter(file => {
      if (!file.path) return false;
      
      const filePath = file.path;
      const fileDir = filePath.substring(0, filePath.lastIndexOf('/'));
      
      // Root level
      if (currentPath.length === 0) {
        return !filePath.includes('/') || fileDir === '';
      }
      
      // In a subdirectory
      return fileDir === currentPathStr || 
             (fileDir.startsWith(currentPathStr + '/') && 
              fileDir.split('/').length === currentPath.length + 1);
    });
  };

  // Group by folder
  const groupedFiles = React.useMemo(() => {
    const current = getCurrentFiles();
    const folders: UploadedFile[] = [];
    const regularFiles: UploadedFile[] = [];

    current.forEach(file => {
      if (file.isFolder) {
        folders.push(file);
      } else {
        regularFiles.push(file);
      }
    });

    return [...folders, ...regularFiles];
  }, [files, currentPath]);

  const handleFileClick = (file: UploadedFile) => {
    if (file.isFolder) {
      const folderPath = file.path?.replace(/\/$/, '').split('/') || [];
      setCurrentPath(folderPath);
    } else {
      onSelectFile(file);
    }
  };

  const navigateToPath = (index: number) => {
    if (index === -1) {
      setCurrentPath([]);
    } else {
      setCurrentPath(currentPath.slice(0, index + 1));
    }
  };

  if (files.length === 0) {
    return (
      <div className="bg-white rounded-lg border border-gray-200 p-8 text-center text-gray-500">
        <p>No files uploaded yet. Upload your first file or folder to get started!</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Breadcrumb Navigation */}
      <div className="flex items-center gap-2 text-sm">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigateToPath(-1)}
          className="gap-1"
        >
          <Home className="w-4 h-4" />
          Root
        </Button>
        {currentPath.map((folder, index) => (
          <React.Fragment key={index}>
            <ChevronRight className="w-4 h-4 text-gray-400" />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigateToPath(index)}
            >
              {folder}
            </Button>
          </React.Fragment>
        ))}
      </div>

      {/* File Table */}
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden shadow-sm">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Name
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Type
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Size
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Upload Date
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {groupedFiles.map((file) => (
              <tr
                key={file.id}
                onClick={() => handleFileClick(file)}
                className={`cursor-pointer hover:bg-gray-50 transition-colors ${
                  selectedFileId === file.id ? 'bg-gray-100' : ''
                }`}
              >
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    {file.isFolder ? (
                      <Folder className="w-5 h-5 text-gray-500" />
                    ) : (
                      <File className="w-5 h-5 text-gray-500" />
                    )}
                    <span className="text-sm font-medium text-gray-900">{file.name}</span>
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className="text-sm text-gray-500">
                    {file.isFolder ? 'Folder' : file.type === 'url' ? 'URL' : file.type.split('/')[1] || 'File'}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className="text-sm text-gray-500">
                    {file.isFolder ? '-' : formatFileSize(file.size)}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className="text-sm text-gray-500">{formatDate(file.uploadDate)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        
        {/* File Count Summary */}
        <div className="bg-gray-50 px-6 py-3 border-t border-gray-200">
          <p className="text-sm text-gray-700">
            Total Items: <span className="font-semibold">{groupedFiles.length}</span>
            {' '}({files.filter(f => f.isFolder).length} folders, {files.filter(f => !f.isFolder).length} files)
          </p>
        </div>
      </div>
    </div>
  );
}

// Add React import
import * as React from 'react';

