import express from "express";
import { userLogin, getUser, getUserHospitals, getAllManagedHospitals, attachHospital } from "../controllers/authControllers.js";
import { authenticateUser } from "../middleware/auth.js";

const router = express.Router();

router.post('/login', userLogin);
router.get('/get-user', authenticateUser, getUser);
router.get('/get-user-hospitals', authenticateUser, getUserHospitals);
router.get('/get-all-managed-hospitals', authenticateUser, getAllManagedHospitals);
router.post('/attach-hospital', authenticateUser, attachHospital);

export default router;