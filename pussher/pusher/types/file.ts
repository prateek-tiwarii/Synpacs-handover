export interface UploadedFile {
  id: string;
  name: string;
  size: number;
  type: string;
  uploadDate: Date;
  url?: string;
  isFolder?: boolean;
  children?: UploadedFile[];
  content?: string;
  path?: string;
  parentId?: string | null;
  uploadedToCloud?: boolean;
  cloudUploadDate?: Date | string;
}
