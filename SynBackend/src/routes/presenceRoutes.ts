import express from 'express';
import {
  heartbeat,
  markOffline,
  getDoctorPresence,
  getSessionHistory,
} from '../controllers/presenceController.js';
import { authenticateUser } from '../middleware/auth.js';
import { checkCoordinatorPermission } from '../config/permission.js';

const router = express.Router();

router.post('/heartbeat', authenticateUser, heartbeat);
router.post('/offline', authenticateUser, markOffline);
router.get('/doctors', authenticateUser, getDoctorPresence);
router.get('/sessions', authenticateUser, checkCoordinatorPermission, getSessionHistory);

export default router;
