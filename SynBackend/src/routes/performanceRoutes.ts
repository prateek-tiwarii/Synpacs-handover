import express from 'express';
import { getPerformance } from '../controllers/performanceController.js';
import { authenticateUser } from '../middleware/auth.js';
import { checkCoordinatorPermission } from '../config/permission.js';

const router = express.Router();

router.post('/', authenticateUser, checkCoordinatorPermission, getPerformance);

export default router;
