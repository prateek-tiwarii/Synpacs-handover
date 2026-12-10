import express from 'express';
import multer from 'multer';
import { getCases, getCaseById, assignCase, getAssignedCases, addNoteToCase, updateNote, addBookmark, removeBookmark, getBookmarkedCases, updateCase, deleteCase, exportCaseDicomZip, createShareLink } from '../controllers/casesController.js';
import { getCaseDocuments, uploadCaseDocument, deleteCaseDocument } from '../controllers/patientController.js';
import { authenticateUser } from '../middleware/auth.js';
import { checkCoordinatorPermission } from '../config/permission.js';

const router = express.Router();

// Configure multer for memory storage (files will be buffered in memory before S3 upload)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024, // 10MB limit per file
    },
    fileFilter: (req, file, cb) => {
        // Accept images only
        if (file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf') {
            cb(null, true);
        } else {
            cb(new Error('Only image files and PDFs are allowed'));
        }
    }
});

router.post('/get-all-cases', authenticateUser, getCases);
router.post('/assign-case', authenticateUser, assignCase);
router.post('/get-assigned-cases', authenticateUser, getAssignedCases);
router.post('/add-note', authenticateUser, addNoteToCase);
router.put('/notes/:noteId', authenticateUser, updateNote);
router.post('/bookmark', authenticateUser, addBookmark);
router.delete('/bookmark', authenticateUser, removeBookmark);
router.get('/bookmark', authenticateUser, getBookmarkedCases);
router.put('/update/:case_id', authenticateUser, upload.array('patient_history', 10), updateCase);
router.delete('/:caseId', authenticateUser, deleteCase);
router.get('/:caseId/export-dicom-zip', authenticateUser, exportCaseDicomZip);
router.post('/:caseId/share-link', authenticateUser, createShareLink);
// Case-scoped patient documents (all authenticated users can list;
// upload restricted to coordinator/super_coordinator; delete restricted to uploader inside controller)
router.get('/:case_id/documents', authenticateUser, getCaseDocuments);
router.post('/:case_id/documents', authenticateUser, checkCoordinatorPermission, upload.single('file'), uploadCaseDocument);
router.delete('/:case_id/documents/:doc_id', authenticateUser, deleteCaseDocument);

router.get('/:id', authenticateUser, getCaseById);

export default router;
