import bcrypt from "bcryptjs";
import { User } from "../models/authModel.js";
import Doctor from "../models/doctorModel.js";
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";

const userLogin = async (req: Request, res: Response) => {
    try {
        const { email, password } = req.body;

        console.log(email, password);

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Missing required fields: email, password'
            });
        }

        const user = await User.findOne({ email }).select('+password_hash');
        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }

        const isPasswordValid = await bcrypt.compare(password, user.password_hash);
        if (!isPasswordValid) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password'
            });
        }

        const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET as string, { expiresIn: '1h' });
        return res.status(200).json({
            success: true,
            message: 'User logged in successfully',
            data: {
                token
            }
        });
    } catch (error) {
        console.log('Error logging in user:', error);
        return res.status(500).json({
            success: false,
            message: 'Error logging in user',
            error: error
        });
    }
}

const getUser = async (req: Request, res: Response) => {
    try {
        const { hospital_id } = req.query;
        const user = await User.findById(req.user._id).select('-password_hash').populate('hospital_id');

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        let selectedHospital = user.hospital_id[0];

        if (hospital_id) {
            const found = user.hospital_id.find((h: any) => h._id.toString() === hospital_id);
            if (found) {
                selectedHospital = found;
            }
        }

        const userObj = user.toObject();
        // @ts-ignore
        userObj.hospital_id = selectedHospital;

        // If user is a doctor, fetch and attach signature_url + medical_registration_number
        if (user.role === 'doctor') {
            const doctor = await Doctor.findOne({ doctor_id: user._id });
            if (doctor) {
                if (doctor.signature_url) {
                    // @ts-ignore
                    userObj.signature_url = doctor.signature_url;
                }
                if (doctor.medical_registration_number) {
                    // @ts-ignore
                    userObj.medical_registration_number = doctor.medical_registration_number;
                }
            }
        }

        return res.status(200).json({
            success: true,
            message: 'User fetched successfully',
            data: userObj
        });
    } catch (error) {
        console.log('Error fetching user:', error);
        return res.status(500).json({
            success: false,
            message: 'Error fetching user',
            error: error
        });
    }
}

const getUserHospitals = async (req: Request, res: Response) => {
    try {
        const user = await User.findById(req.user._id).populate('hospital_id');

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        const cleaned_hospitals = user.hospital_id.map((h: any) => {
            return {
                _id: h._id,
                name: h.name,
                subscription: h.subscription
            };
        });
        if (!['super_coordinator', 'coordinator'].includes(user.role)) {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Only coordinators can access this resource.'
            });
        }

        return res.status(200).json({
            success: true,
            message: 'User hospitals fetched successfully',
            data: cleaned_hospitals
        });
    } catch (error) {
        console.log('Error fetching user hospitals:', error);
        return res.status(500).json({
            success: false,
            message: 'Error fetching user hospitals',
            error: error
        });
    }
}

const getAllManagedHospitals = async (req: Request, res: Response) => {
    try {
        const user = await User.findById(req.user._id).populate('hospital_id');

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        return res.status(200).json({
            success: true,
            message: 'User hospitals fetched successfully',
            data: user.hospital_id
        });
    } catch (error) {
        console.log('Error fetching user hospitals:', error);
        return res.status(500).json({
            success: false,
            message: 'Error fetching user hospitals',
            error: error
        });
    }
}

const attachHospital = async (req: Request, res: Response) => {
    try {
        const { userId, hospitalId } = req.body;

        // Validate required fields
        if (!userId || !hospitalId) {
            return res.status(400).json({
                success: false,
                message: 'Missing required fields: userId, hospitalId'
            });
        }

        // Find the target user
        const targetUser = await User.findById(userId);

        if (!targetUser) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        // Check if user is a super_coordinator or coordinator
        if (!['super_coordinator', 'coordinator'].includes(targetUser.role)) {
            return res.status(403).json({
                success: false,
                message: 'Hospital can only be attached to super_coordinator or coordinator roles'
            });
        }

        // Check if hospital is already attached
        const isHospitalAttached = targetUser.hospital_id.some(
            (id) => id.toString() === hospitalId
        );

        if (isHospitalAttached) {
            return res.status(400).json({
                success: false,
                message: 'Hospital is already attached to this user'
            });
        }

        // Attach the hospital
        targetUser.hospital_id.push(hospitalId);
        await targetUser.save();

        return res.status(200).json({
            success: true,
            message: 'Hospital attached successfully',
            data: {
                userId: targetUser._id,
                hospitalId: hospitalId,
                totalHospitals: targetUser.hospital_id.length
            }
        });
    } catch (error) {
        console.log('Error attaching hospital:', error);
        return res.status(500).json({
            success: false,
            message: 'Error attaching hospital',
            error: error
        });
    }
}

export { userLogin, getUser, getUserHospitals, getAllManagedHospitals, attachHospital };