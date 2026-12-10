import express from 'express';
import multer from 'multer';
import { createNewPatient, getAllPatients, assignPatientToDoctor, getPatientById, getPatientNotes, addPatientNote, updatePatientNote, uploadPatientDocument, updatePatientDocument, deletePatientDocument } from '../controllers/patientController.js';
import { getBookmarkedCases } from '../controllers/casesController.js';
import { authenticateUser } from '../middleware/auth.js';
import { checkSuperCoordinatorPermission, checkCoordinatorPermission } from '../config/permission.js';

const router = express.Router();

// Configure multer for memory storage (files will be buffered in memory before S3 upload)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024, // 10MB limit
    },
});

router.post('/add-new', authenticateUser, checkSuperCoordinatorPermission, createNewPatient);
router.post('/get-all', authenticateUser,checkSuperCoordinatorPermission, getAllPatients);

// Get bookmarked cases for the authenticated doctor (must be before /:patient_id)
router.get('/get-bookmarked-cases', authenticateUser, getBookmarkedCases);

router.get('/:patient_id', authenticateUser, getPatientById);
router.put('/assign-to-doctor/:patient_id', authenticateUser, checkCoordinatorPermission, assignPatientToDoctor);

// Patient notes
router.get('/:patient_id/notes', authenticateUser, getPatientNotes);
router.post('/:patient_id/notes', authenticateUser, addPatientNote);
router.put('/:patient_id/notes/:note_id', authenticateUser, updatePatientNote);

// Upload document to patient (only coordinator/super_coordinator; doctor has view-only access)
router.post('/:patient_id/documents', authenticateUser, checkCoordinatorPermission, upload.single('file'), uploadPatientDocument);
router.put('/:patient_id/documents/:doc_id', authenticateUser, checkCoordinatorPermission, upload.single('file'), updatePatientDocument);
router.delete('/:patient_id/documents/:doc_id', authenticateUser, checkCoordinatorPermission, deletePatientDocument);

export default router;
