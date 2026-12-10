import express from 'express';
import {
    createAutomationRule,
    updateAutomationRule,
    toggleAutomationRule,
    deleteAutomationRule,
    listAutomationRules,
    getAutomationRulesByHospital,
} from '../controllers/automationController.js';
import { authenticateUser, authenticateServiceOrUser } from '../middleware/auth.js';
import { checkCoordinatorPermission } from '../config/permission.js';

const router = express.Router();

// Coordinator UI surface
router.get('/list', authenticateUser, checkCoordinatorPermission, listAutomationRules);
router.post('/create', authenticateUser, checkCoordinatorPermission, createAutomationRule);
router.patch('/:id/toggle', authenticateUser, checkCoordinatorPermission, toggleAutomationRule);
router.patch('/:id', authenticateUser, checkCoordinatorPermission, updateAutomationRule);
router.delete('/:id', authenticateUser, checkCoordinatorPermission, deleteAutomationRule);

// Consumed by the pusher / internal services (or any coordinator JWT for that hospital).
// Accepts X-API-Key (AUTOMATION_API_KEY) as a service credential.
router.get(
    '/by-hospital/:hospital_id',
    authenticateServiceOrUser,
    getAutomationRulesByHospital
);

export default router;
