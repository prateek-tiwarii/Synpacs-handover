'use client';

import { useState, useRef } from 'react';
import { UploadedFile } from '@/types/file';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Upload, Link, FolderUp } from 'lucide-react';

interface FileUploadProps {
  onFileUpload: (file: UploadedFile) => void;
}

export default function FileUpload({ onFileUpload }: FileUploadProps) {
  const [urlInput, setUrlInput] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const handleUrlUpload = () => {
    if (!urlInput.trim()) return;

    const file: UploadedFile = {
      id: Date.now().toString(),
      name: urlInput.split('/').pop() || 'URL File',
      size: 0,
      type: 'url',
      uploadDate: new Date(),
      url: urlInput,
      path: urlInput.split('/').pop() || 'URL File'
    };

    onFileUpload(file);
    setUrlInput('');
  };

  const readFileContent = (file: File): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target?.result as string || '');
      reader.onerror = () => resolve('');
      
      // Only read text files
      if (file.type.startsWith('text/') || 
          file.name.endsWith('.json') || 
          file.name.endsWith('.md') ||
          file.name.endsWith('.js') ||
          file.name.endsWith('.ts') ||
          file.name.endsWith('.tsx') ||
          file.name.endsWith('.jsx') ||
          file.name.endsWith('.css') ||
          file.name.endsWith('.html')) {
        reader.readAsText(file);
      } else {
        resolve('');
      }
    });
  };

  const handleFileSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const content = await readFileContent(file);
      
      const uploadedFile: UploadedFile = {
        id: Date.now().toString() + Math.random(),
        name: file.name,
        size: file.size,
        type: file.type || 'unknown',
        uploadDate: new Date(),
        content: content,
        path: file.name,
        isFolder: false
      };

      onFileUpload(uploadedFile);
    }
  };

  const processFiles = async (items: DataTransferItemList) => {
    const fileEntries: UploadedFile[] = [];

    const traverseFileTree = async (entry: any, path = ''): Promise<void> => {
      return new Promise(async (resolve) => {
        if (entry.isFile) {
          entry.file(async (file: File) => {
            const content = await readFileContent(file);
            const filePath = path + file.name;
            
            fileEntries.push({
              id: Date.now().toString() + Math.random(),
              name: file.name,
              size: file.size,
              type: file.type || 'unknown',
              uploadDate: new Date(),
              content: content,
              path: filePath,
              isFolder: false
            });
            resolve();
          });
        } else if (entry.isDirectory) {
          const dirReader = entry.createReader();
          const dirPath = path + entry.name + '/';
          
          fileEntries.push({
            id: Date.now().toString() + Math.random(),
            name: entry.name,
            size: 0,
            type: 'folder',
            uploadDate: new Date(),
            path: dirPath,
            isFolder: true,
            children: []
          });

          dirReader.readEntries(async (entries: any[]) => {
            for (const entry of entries) {
              await traverseFileTree(entry, dirPath);
            }
            resolve();
          });
        } else {
          resolve();
        }
      });
    };

    for (let i = 0; i < items.length; i++) {
      const item = items[i].webkitGetAsEntry?.();
      if (item) {
        await traverseFileTree(item);
      }
    }

    return fileEntries;
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    const items = e.dataTransfer.items;
    if (items) {
      const files = await processFiles(items);
      files.forEach(file => onFileUpload(file));
    } else {
      handleFileSelect(e.dataTransfer.files);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">Upload your files here</h2>

      {/* URL Upload */}
      <div className="space-y-2">
        <label className="block text-sm font-medium text-gray-700">By URL:</label>
        <div className="flex gap-2">
          <Input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://example.com/file.txt"
            className="flex-1"
          />
          <Button onClick={handleUrlUpload} className="gap-2">
            <Link className="w-4 h-4" />
            Upload
          </Button>
        </div>
      </div>

      {/* File/Folder Upload */}
      <div className="space-y-2">
        <label className="block text-sm font-medium text-gray-700">As file or folder:</label>
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
            isDragging
              ? 'border-black bg-gray-50'
              : 'border-gray-300 hover:border-gray-400'
          }`}
        >
          <div className="flex flex-col items-center">
            <Upload className="w-12 h-12 text-gray-400 mb-3" />
            <p className="text-sm text-gray-600 mb-1">
              Drag and drop folders here
            </p>
            <p className="text-xs text-gray-500">Supports nested folder structures</p>
          </div>
          <input
            ref={folderInputRef}
            type="file"
            // @ts-ignore
            webkitdirectory=""
            directory=""
            multiple
            onChange={(e) => handleFileSelect(e.target.files)}
            className="hidden"
          />
        </div>
        <Button
          onClick={() => folderInputRef.current?.click()}
          variant="outline"
          className="w-full gap-2"
        >
          <FolderUp className="w-4 h-4" />
          Select Folder
        </Button>
      </div>
    </div>
  );
}

