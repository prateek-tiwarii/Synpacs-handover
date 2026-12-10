// import express from 'express';
// import {
//     createReport,
//     getReportById,
//     getReportByCaseId,
//     getReports,
//     updateReport,
//     reviewReport,
//     signOffReport,
//     downloadReport,
//     deleteReport,
//     getReportVersionHistory,
//     getReportVersion,
// } from '../controllers/reportController.js';
// import { authenticateUser } from '../middleware/auth.js';

// const router = express.Router();

// // Create a new report
// router.post('/', authenticateUser, createReport);

// // Get all reports with filters (pagination)
// router.post('/list', authenticateUser, getReports);

// // Get report by case ID
// router.get('/case/:caseId', authenticateUser, getReportByCaseId);

// // Get report by ID
// router.get('/:id', authenticateUser, getReportById);

// // Download report with full details (report + doctor + patient)
// router.get('/:id/download', authenticateUser, downloadReport);

// // Update report
// router.put('/:id', authenticateUser, updateReport);

// // Review report
// router.put('/:id/review', authenticateUser, reviewReport);

// // Sign off report
// router.put('/:id/signoff', authenticateUser, signOffReport);

// // Get version history
// router.get('/:id/versions', authenticateUser, getReportVersionHistory);

// // Get specific version
// router.get('/:id/versions/:versionNumber', authenticateUser, getReportVersion);

// // Delete report (drafts only)
// router.delete('/:id', authenticateUser, deleteReport);

// export default router;



import express from 'express';
import {
    createReport,
    getReportById,
    getReportByCaseId,
    getReports,
    updateReport,
    reviewReport,
    signOffReport,
    downloadReport,
    deleteReport,
    getReportVersionHistory,
    getReportVersion,
    getReportsByPatientId,
    getReportsByCaseId,
    addAddendumToReport,

} from '../controllers/reportController.js';
import { authenticateUser } from '../middleware/auth.js';

const router = express.Router();

// Create a new report
router.post('/', authenticateUser, createReport);

// Get all reports with filters (pagination)
router.post('/list', authenticateUser, getReports);

// Get report by case ID - MUST come before /:id
router.get('/case/:caseId', authenticateUser, getReportByCaseId);
router.get('/case/:caseId/all', authenticateUser, getReportsByCaseId);

// Patient history route must come before /:id
router.get('/patient/:patientId', authenticateUser, getReportsByPatientId);

// ====== SPECIFIC ROUTES with :id param - MUST come before generic /:id ======
// Get specific version (most specific route)
router.get('/:id/versions/:versionNumber', authenticateUser, getReportVersion);

// Get version history
router.get('/:id/versions', authenticateUser, getReportVersionHistory);

// Download report with full details (report + doctor + patient)
router.get('/:id/download', authenticateUser, downloadReport);

// ====== GENERIC ROUTES - Come after specific routes ======
// Get report by ID - This MUST come after more specific routes
router.get('/:id', authenticateUser, getReportById);

// Update report
router.put('/:id', authenticateUser, updateReport);

// Review report
router.put('/:id/review', authenticateUser, reviewReport);

// Sign off report
router.put('/:id/signoff', authenticateUser, signOffReport);
router.post('/:id/addendum', authenticateUser, addAddendumToReport);

// Delete report (drafts only)
router.delete('/:id', authenticateUser, deleteReport);

export default router;
