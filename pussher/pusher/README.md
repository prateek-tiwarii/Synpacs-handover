# File Uploader Application

A modern, clean file uploader application built with Next.js 16, React 19, and TypeScript.

## Features

- 🔐 **User Authentication**: Simple login with demo credentials
- 📁 **File Upload**: Upload files via drag-and-drop or file selection
- 🔗 **URL Upload**: Upload files by providing a URL
- 📊 **File Management**: View uploaded files in a table with details
- 👁️ **File Preview**: Select and preview file information
- 🗑️ **File Deletion**: Remove unwanted files
- 💾 **Persistent Storage**: Files are saved in browser localStorage

## Default Credentials

- **Email**: `userDemo@gmail.com`
- **Password**: `test1234`

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

Login with the demo credentials above to access the file uploader dashboard.

## Project Structure

```
pusher/
├── app/
│   ├── dashboard/          # Main dashboard page
│   ├── login/              # Login page
│   ├── layout.tsx          # Root layout with AuthProvider
│   └── page.tsx            # Landing page
├── components/
│   ├── Sidebar.tsx         # Navigation sidebar
│   ├── FileUpload.tsx      # File upload component
│   ├── FilePreview.tsx     # File preview panel
│   └── FileTable.tsx       # File listing table
├── contexts/
│   └── AuthContext.tsx     # Authentication context
└── types/
    └── file.ts             # TypeScript interfaces
```

## Usage

### Uploading Files

1. **By URL**: Enter a file URL and click "Upload"
2. **By File**: Drag and drop files or click to select

### Managing Files

- Click on any file in the table to view details
- Edit file name and description in the preview panel
- Delete files using the delete button

## Technologies Used

- **Next.js 16**: React framework
- **React 19**: UI library
- **TypeScript**: Type-safe development
- **Tailwind CSS**: Styling
- **Context API**: State management

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme).

Check out the [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
