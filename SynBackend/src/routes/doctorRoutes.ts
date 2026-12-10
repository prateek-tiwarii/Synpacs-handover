import express from 'express';
import multer from 'multer';
import { check_health, createNewDoctor, getAllDoctors, getAssignedPatients, getAvailableDoctors, uploadSignature, uploadSignatureForDoctor, getPatientsByCenter, updateDoctorNote } from '../controllers/doctorController.js';
import { authenticateUser } from '../middleware/auth.js';
import { checkCoordinatorPermission, checkDoctorPermission } from '../config/permission.js';

const router = express.Router();

// Configure multer for memory storage (files will be buffered in memory before S3 upload)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024, // 5MB limit for signatures
    },
});

router.get('/health', check_health);

router.post('/create-new', authenticateUser, checkCoordinatorPermission, createNewDoctor);

router.post('/get-all-doctors', authenticateUser, checkCoordinatorPermission, getAllDoctors);

router.get('/assigned-patients', authenticateUser, getAssignedPatients);

router.post('/get-available-doctors', authenticateUser, getAvailableDoctors);

// Get all patients by center/hospital ID
router.get('/center/:center_id/patients', getPatientsByCenter);

// Upload signature (doctors only)
router.post('/upload-signature', authenticateUser, checkDoctorPermission, upload.single('signature'), uploadSignature);

// Upload signature for a specific doctor (coordinator+, used during doctor creation)
router.post('/:doctor_user_id/signature', authenticateUser, checkCoordinatorPermission, upload.single('signature'), uploadSignatureForDoctor);

// Update doctor note (coordinator+)
router.patch('/:doctor_user_id/note', authenticateUser, checkCoordinatorPermission, updateDoctorNote);

export default router;
