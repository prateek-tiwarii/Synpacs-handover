import express from "express";
import multer from "multer";
import { addNewUser, getAllHospitalUsers, deleteUser, updateProfile, updateReportIdentification, updatePassword, uploadSignature, uploadAvatar, uploadDegreeDocs, resetUserPassword } from "../controllers/userController.js";
import { checkUserCreationPermission, checkCoordinatorPermission } from "../config/permission.js";
import { authenticateUser } from "../middleware/auth.js";

const router = express.Router();

// Configure multer for memory storage
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024, // 5MB limit
    },
    fileFilter: (req, file, cb) => {
        // Accept only images
        if (file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('Only image files are allowed'));
        }
    }
});

// Multer config for degree / credential documents (images, PDF, DOC/DOCX)
const ALLOWED_DOC_MIME_TYPES = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

const docUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024, // 10MB limit
    },
    fileFilter: (req, file, cb) => {
        if (
            file.mimetype.startsWith('image/') ||
            ALLOWED_DOC_MIME_TYPES.includes(file.mimetype)
        ) {
            cb(null, true);
        } else {
            cb(new Error('Only image, PDF, or Word documents are allowed'));
        }
    }
});

router.post('/create-user', authenticateUser, checkUserCreationPermission, addNewUser);
router.post('/get-all-users', authenticateUser, checkCoordinatorPermission, getAllHospitalUsers);
router.delete('/delete/:userId', authenticateUser, checkCoordinatorPermission, deleteUser);
router.put('/update-profile', authenticateUser, updateProfile);
router.put('/update-report-identification', authenticateUser, updateReportIdentification);
router.put('/update-password', authenticateUser, updatePassword);
router.post('/:userId/reset-password', authenticateUser, checkCoordinatorPermission, resetUserPassword);
router.post('/upload-signature', authenticateUser, upload.single('signature'), uploadSignature);
router.post('/upload-avatar', authenticateUser, upload.single('avatar'), uploadAvatar);
router.post('/upload-degree-docs', authenticateUser, docUpload.array('documents', 10), uploadDegreeDocs);

export default router;
