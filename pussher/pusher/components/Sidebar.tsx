'use client';

import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { Link as LinkIcon, FolderOpen, LogOut, Plus, Upload } from 'lucide-react';
import { Button } from './ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';

export default function Sidebar() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [openDialog, setOpenDialog] = useState(false);

  const handleLogout = () => {
    logout();
    router.push('/login');
  };

  const handleUploadNew = () => {
    setOpenDialog(false);
    router.push('/dashboard/upload');
  };

  const menuItems = [
    { name: 'My Links', path: '/dashboard/links', icon: LinkIcon },
    { name: 'My Files', path: '/dashboard', icon: FolderOpen }
  ];

  return (
    <div className="w-64 bg-black text-white h-screen flex flex-col border-r border-gray-800 overflow-hidden">
      {/* User Profile */}
      <div className="p-6 border-b border-gray-800">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center text-lg font-semibold">
            {user?.email.charAt(0).toUpperCase()}
          </div>
          <div>
            <p className="font-semibold text-sm">August Lanhart</p>
            <p className="text-xs text-gray-400">@{user?.email.split('@')[0]}</p>
          </div>
        </div>
      </div>

      {/* Upload Button */}
      <div className="p-4">
        <AlertDialog open={openDialog} onOpenChange={setOpenDialog}>
          <Button 
            onClick={() => setOpenDialog(true)}
            className="w-full bg-white text-black hover:bg-gray-200 gap-2"
          >
            <Upload className="w-4 h-4" />
            Upload New File
          </Button>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Save Changes?</AlertDialogTitle>
              <AlertDialogDescription>
                Opening a new file upload will discard any current draft or unsaved changes. Do you want to continue?
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleUploadNew}>
                Continue
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      {/* Menu Items */}
      <nav className="flex-1 px-4 overflow-y-auto">
        {menuItems.map((item) => {
          const Icon = item.icon;
          const isDisabled = item.name === 'My Links';
          return (
            <Link
              key={item.path}
              href={isDisabled ? '#' : item.path}
              onClick={(e) => isDisabled && e.preventDefault()}
              className={`flex items-center space-x-3 py-3 px-4 rounded-md mb-1 transition-colors ${
                isDisabled
                  ? 'text-gray-600 cursor-not-allowed opacity-50'
                  : pathname === item.path
                  ? 'bg-gray-900 text-white'
                  : 'text-gray-400 hover:bg-gray-900 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-sm">{item.name}</span>
            </Link>
          );
        })}
      </nav>

      {/* Logout Button */}
      <div className="p-4 border-t border-gray-800">
        <Button
          onClick={handleLogout}
          variant="ghost"
          className="w-full justify-start text-gray-400 hover:text-white hover:bg-gray-900 gap-2"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout</span>
        </Button>
      </div>
    </div>
  );
}
