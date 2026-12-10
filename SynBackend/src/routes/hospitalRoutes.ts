import { Router } from 'express';
import { addNewHospital, getHospitalStats } from '../controllers/hospitalController.js';
import { authenticateUser } from '../middleware/auth.js';

const router = Router();

router.post('/add-new-hospital', addNewHospital);
router.post('/get-stats', authenticateUser, getHospitalStats);

export default router;