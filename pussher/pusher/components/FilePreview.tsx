'use client';

import { UploadedFile } from '@/types/file';
import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Download, Trash2, File, Folder } from 'lucide-react';

interface FilePreviewProps {
  files: UploadedFile[];
  selectedFile: UploadedFile | null;
  onSelectFile: (file: UploadedFile) => void;
  onDeleteFile: (fileId: string) => void;
}

export default function FilePreview({ 
  files, 
  selectedFile, 
  onSelectFile,
  onDeleteFile 
}: FilePreviewProps) {
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState('');
  const [description, setDescription] = useState('');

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
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(date));
  };

  return (
    <Card className="border-gray-200">
      <CardHeader>
        <CardTitle className="text-lg">File Preview</CardTitle>
      </CardHeader>
      <CardContent>
        {selectedFile ? (
          <div className="space-y-4">
            {/* File Icon/Preview */}
            <div className="flex justify-center items-center h-32 bg-gray-50 rounded border border-gray-200">
              {selectedFile.isFolder ? (
                <Folder className="w-16 h-16 text-gray-400" />
              ) : (
                <File className="w-16 h-16 text-gray-400" />
              )}
            </div>

            {/* File Details */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Name:</label>
                {editingName ? (
                  <Input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onBlur={() => setEditingName(false)}
                    className="text-sm"
                    autoFocus
                  />
                ) : (
                  <p
                    className="text-sm font-medium cursor-pointer hover:text-black"
                    onClick={() => {
                      setNewName(selectedFile.name);
                      setEditingName(true);
                    }}
                  >
                    {selectedFile.name}
                  </p>
                )}
              </div>

              {!selectedFile.isFolder && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Size:</label>
                    <p className="text-sm">{formatFileSize(selectedFile.size)}</p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Type:</label>
                    <p className="text-sm">{selectedFile.type || 'Unknown'}</p>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Path:</label>
                <p className="text-sm text-gray-600 break-all">{selectedFile.path || 'N/A'}</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Uploaded:</label>
                <p className="text-sm">{formatDate(selectedFile.uploadDate)}</p>
              </div>

              {/* File Content Preview */}
              {selectedFile.content && !selectedFile.isFolder && (
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Content:</label>
                  <div className="bg-gray-50 border border-gray-200 rounded p-3 max-h-64 overflow-auto">
                    <pre className="text-xs text-gray-800 whitespace-pre-wrap font-mono">
                      {selectedFile.content.slice(0, 2000)}
                      {selectedFile.content.length > 2000 && '...'}
                    </pre>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Description:</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Click to add a description"
                  className="w-full px-3 py-2 border border-gray-300 rounded text-sm resize-none focus:outline-none focus:ring-2 focus:ring-black"
                  rows={3}
                />
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 pt-2">
              {!selectedFile.isFolder && (
                <Button className="w-full gap-2" variant="outline">
                  <Download className="w-4 h-4" />
                  Download File
                </Button>
              )}

              <Button 
                onClick={() => onDeleteFile(selectedFile.id)}
                className="w-full gap-2"
                variant="destructive"
              >
                <Trash2 className="w-4 h-4" />
                Delete {selectedFile.isFolder ? 'Folder' : 'File'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="bg-gray-50 rounded-lg p-8 text-center text-gray-500 border border-gray-200">
            <p>Select a file or folder to preview</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

