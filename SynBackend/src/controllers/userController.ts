import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { User } from "../models/authModel.js";
import Doctor from "../models/doctorModel.js";
import { uploadToS3 } from "../config/s3.js";

const addNewUser = async (req: Request, res: Response) => {
    try {
        const { email, full_name, phone, role, created_by, speciality, available_days, available_times, on_call, qualification, medical_registration_number, scope, hospital_id: requestHospitalId, hospital_ids, display_name, doctor_note, note, password: providedPassword } = req.body;
        
        // Get the requesting user's hospitals
        const requestingUserHospitals = req.user?.hospital_id;
        
        if (!email || !full_name || !phone || !role) {
            return res.status(400).json({
                success: false,
                message: "Missing required fields: email, full_name, phone, role"
            });
        }

        if (role === 'doctor' && (!speciality || !available_days || !available_times || !qualification || !medical_registration_number || !scope)) {
            return res.status(400).json({
                success: false,
                message: "Missing required doctor fields: speciality, available_days, available_times, qualification, medical_registration_number, scope"
            });
        }

        // Validate requesting user has hospitals
        if (!requestingUserHospitals || requestingUserHospitals.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Hospital ID not found in user session"
            });
        }

        // Determine which hospital(s) to create the user in
        let targetHospitalIds: string[];
        
        if (Array.isArray(hospital_ids) && hospital_ids.length > 0) {
            const requestingIds = requestingUserHospitals.map((id: any) => id.toString());
            for (const hid of hospital_ids) {
                if (!requestingIds.includes(hid.toString())) {
                    return res.status(403).json({
                        success: false,
                        message: "Access denied. You don't have permission to create users in this hospital"
                    });
                }
            }
            targetHospitalIds = [...new Set(hospital_ids.map((id: any) => id.toString()))];
        } else if (requestHospitalId) {
            const hasAccess = requestingUserHospitals.some(
                (id: any) => id.toString() === requestHospitalId.toString()
            );
            
            if (!hasAccess) {
                return res.status(403).json({
                    success: false,
                    message: "Access denied. You don't have permission to create users in this hospital"
                });
            }
            targetHospitalIds = [requestHospitalId.toString()];
        } else {
            targetHospitalIds = [requestingUserHospitals[0].toString()];
        }

        if (phone.length < 4) {
            return res.status(400).json({
                success: false,
                message: "Phone number must be at least 4 digits"
            });
        }

        if (full_name.length < 4) {
            return res.status(400).json({
                success: false,
                message: "Name must be at least 4 characters"
            });
        }

        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "User with this email already exists"
            });
        }

        let generatedPassword: string;
        if (typeof providedPassword === 'string' && providedPassword.trim().length >= 6) {
            generatedPassword = providedPassword.trim();
        } else {
            const namePrefix = full_name.substring(0, 4);
            const phoneSuffix = phone.substring(phone.length - 4);
            generatedPassword = `${namePrefix}${phoneSuffix}`;
        }

        const saltRounds = 12;
        const password_hash = await bcrypt.hash(generatedPassword, saltRounds);

        const newUser = new User({
            email,
            password_hash,
            full_name,
            phone,
            role,
            hospital_id: targetHospitalIds,
            created_by,
            is_active: true,
            ...(display_name ? { display_name } : {})
        });

        const savedUser = await newUser.save();

        if (role === 'doctor') {
            const formattedAvailableTimes = available_times.map((time: any) => `${time.start}-${time.end}`);

            const newDoctor = new Doctor({
                doctor_id: savedUser._id,
                speciality,
                qualification,
                medical_registration_number,
                scope,
                availability: [{
                    available_days,
                    available_times: formattedAvailableTimes,
                    on_call: on_call || false
                }],
                assignedPatients: [],
                ...((note || doctor_note) ? { note: note ?? doctor_note } : {})
            });

            await newDoctor.save();
        }

        const userResponse = {
            _id: savedUser._id,
            email: savedUser.email,
            full_name: savedUser.full_name,
            phone: savedUser.phone,
            role: savedUser.role,
            hospital_id: savedUser.hospital_id,
            created_by: savedUser.created_by,
            is_active: savedUser.is_active,
            display_name: savedUser.display_name,
            createdAt: savedUser.createdAt,
            updatedAt: savedUser.updatedAt,
            generated_password: generatedPassword
        };

        res.status(201).json({
            success: true,
            message: `User${role === 'doctor' ? ' and doctor profile' : ''} created successfully`,
            data: userResponse
        });

    } catch (error) {
        console.error("Error creating user:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const getAllHospitalUsers = async (req: Request, res: Response) => {
    try {
        const { active_hospital } = req.body;
        const hospital_id = active_hospital || req.user?.hospital_id;

        if (!hospital_id) {
            return res.status(400).json({
                success: false,
                message: "Active Hospital ID is required"
            });
        }
        
        const users = await User.find({ hospital_id: { $in: [hospital_id] } })
            .select('-password_hash')
            .populate('created_by', 'full_name');


        res.status(200).json({
            success: true,
            message: "Users retrieved successfully",
            data: users
        });

    } catch (error) {
        console.error("Error retrieving users:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const updateProfile = async (req: Request, res: Response) => {
    try {
        const userId = req.user?._id;
        const {
            email,
            full_name,
            phone,
            designation,
            specialty,
            license_number,
            medical_registration_number,
            timezone,
            hospital_affiliations,
            avatar_url
        } = req.body;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "User not authenticated"
            });
        }

        // At least one field should be provided
        if (!email && !full_name && !phone && !designation && !specialty && !license_number && medical_registration_number === undefined && !timezone && !hospital_affiliations && !avatar_url) {
            return res.status(400).json({
                success: false,
                message: "At least one field is required to update"
            });
        }

        const updateData: { 
            email?: string; 
            full_name?: string; 
            phone?: string;
            designation?: string;
            specialty?: string;
            license_number?: string;
            timezone?: string;
            hospital_affiliations?: string[];
            avatar_url?: string;
        } = {};

        if (email) {
            // Check if email is already taken by another user
            const existingUser = await User.findOne({ email, _id: { $ne: userId } });
            if (existingUser) {
                return res.status(409).json({
                    success: false,
                    message: "Email is already in use by another user"
                });
            }
            updateData.email = email;
        }

        if (full_name) {
            if (full_name.length < 4) {
                return res.status(400).json({
                    success: false,
                    message: "Name must be at least 4 characters"
                });
            }
            updateData.full_name = full_name;
        }

        if (phone) {
            if (phone.length < 4) {
                return res.status(400).json({
                    success: false,
                    message: "Phone number must be at least 4 digits"
                });
            }
            updateData.phone = phone;
        }

        if (designation !== undefined) {
            updateData.designation = designation;
        }

        if (specialty !== undefined) {
            updateData.specialty = specialty;
        }

        if (license_number !== undefined) {
            updateData.license_number = license_number;
        }

        if (timezone !== undefined) {
            updateData.timezone = timezone;
        }

        if (hospital_affiliations !== undefined) {
            updateData.hospital_affiliations = hospital_affiliations;
        }

        if (avatar_url !== undefined) {
            updateData.avatar_url = avatar_url;
        }

        const updatedUser = await User.findByIdAndUpdate(
            userId,
            updateData,
            { new: true, runValidators: true }
        ).select('-password_hash');

        if (!updatedUser) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        const responseUser: any = updatedUser.toObject();

        if (updatedUser.role === 'doctor') {
            if (medical_registration_number !== undefined && medical_registration_number !== '') {
                await Doctor.findOneAndUpdate(
                    { doctor_id: userId },
                    { medical_registration_number },
                    { new: true }
                );
            }
            const doctor = await Doctor.findOne({ doctor_id: userId });
            if (doctor?.medical_registration_number) {
                responseUser.medical_registration_number = doctor.medical_registration_number;
            }
        }

        res.status(200).json({
            success: true,
            message: "Profile updated successfully",
            data: responseUser
        });

    } catch (error) {
        console.error("Error updating profile:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const updateReportIdentification = async (req: Request, res: Response) => {
    try {
        const userId = req.user?._id;
        const { 
            display_name, 
            signature_placement, 
            signature_url, 
            degree_images 
        } = req.body;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "User not authenticated"
            });
        }

        // At least one field should be provided
        if (!display_name && !signature_placement && !signature_url && !degree_images) {
            return res.status(400).json({
                success: false,
                message: "At least one field is required to update"
            });
        }

        const updateData: { 
            display_name?: string;
            signature_placement?: 'bottom_right' | 'bottom_left';
            signature_url?: string;
            degree_images?: string[];
        } = {};

        if (display_name !== undefined) {
            updateData.display_name = display_name;
        }

        if (signature_placement !== undefined) {
            updateData.signature_placement = signature_placement;
        }

        if (signature_url !== undefined) {
            updateData.signature_url = signature_url;
        }

        if (degree_images !== undefined) {
            updateData.degree_images = degree_images;
        }

        const updatedUser = await User.findByIdAndUpdate(
            userId,
            updateData,
            { new: true, runValidators: true }
        ).select('-password_hash');

        if (!updatedUser) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Report identification settings updated successfully",
            data: updatedUser
        });

    } catch (error) {
        console.error("Error updating report identification:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const updatePassword = async (req: Request, res: Response) => {
    try {
        const userId = req.user?._id;
        const { old_password, new_password } = req.body;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "User not authenticated"
            });
        }

        if (!old_password || !new_password) {
            return res.status(400).json({
                success: false,
                message: "Both old_password and new_password are required"
            });
        }

        if (new_password.length < 6) {
            return res.status(400).json({
                success: false,
                message: "New password must be at least 6 characters"
            });
        }

        // Get user with password_hash
        const user = await User.findById(userId).select('+password_hash');

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        // Verify old password
        const isOldPasswordValid = await bcrypt.compare(old_password, user.password_hash);

        if (!isOldPasswordValid) {
            return res.status(401).json({
                success: false,
                message: "Current password is incorrect"
            });
        }

        // Hash new password
        const saltRounds = 12;
        const newPasswordHash = await bcrypt.hash(new_password, saltRounds);

        // Update password
        user.password_hash = newPasswordHash;
        await user.save();

        res.status(200).json({
            success: true,
            message: "Password updated successfully"
        });

    } catch (error) {
        console.error("Error updating password:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const deleteUser = async (req: Request, res: Response) => {
    try {
        const { userId } = req.params;
        const requestingUser = req.user;

        if (!requestingUser) {
            return res.status(401).json({
                success: false,
                message: "User not authenticated"
            });
        }

        if (requestingUser.role !== 'coordinator' && requestingUser.role !== 'super_coordinator') {
            return res.status(403).json({
                success: false,
                message: "Access denied. Only coordinators can delete users"
            });
        }

        const userToDelete = await User.findById(userId);

        if (!userToDelete) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        if (userToDelete.hospital_id.toString() !== requestingUser.hospital_id.toString()) {
            return res.status(403).json({
                success: false,
                message: "Access denied. You can only delete users from your hospital"
            });
        }

        if (!userToDelete.is_active) {
            return res.status(400).json({
                success: false,
                message: "User is already inactive"
            });
        }

        userToDelete.is_active = false;
        await userToDelete.save();

        if (userToDelete.role === 'doctor') {
            const doctorRecord = await Doctor.findOne({ doctor_id: userId });
            if (doctorRecord) {
                await Doctor.findByIdAndDelete(doctorRecord._id);
            }
        }

        res.status(200).json({
            success: true,
            message: "User deleted successfully",
            data: {
                userId: userToDelete._id,
                email: userToDelete.email,
                full_name: userToDelete.full_name,
                role: userToDelete.role
            }
        });

    } catch (error) {
        console.error("Error deleting user:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const uploadSignature = async (req: Request, res: Response) => {
    try {
        const userId = req.user?._id;
        const file = req.file;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "User not authenticated"
            });
        }

        if (!file) {
            return res.status(400).json({
                success: false,
                message: "No file uploaded"
            });
        }

        // Upload to S3
        const s3Url = await uploadToS3(file, "signatures");

        // Update user with signature URL
        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { signature_url: s3Url },
            { new: true, runValidators: true }
        ).select('-password_hash');

        if (!updatedUser) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Signature uploaded successfully",
            data: {
                signature_url: s3Url,
                user: updatedUser
            }
        });

    } catch (error) {
        console.error("Error uploading signature:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const uploadAvatar = async (req: Request, res: Response) => {
    try {
        const userId = req.user?._id;
        const file = req.file;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "User not authenticated"
            });
        }

        if (!file) {
            return res.status(400).json({
                success: false,
                message: "No file uploaded"
            });
        }

        // Upload to S3 under the doctor_profile_pic folder
        const s3Url = await uploadToS3(file, "doctor_profile_pic");

        // Persist the avatar URL on the user document in MongoDB
        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { avatar_url: s3Url },
            { new: true, runValidators: true }
        ).select('-password_hash');

        if (!updatedUser) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        res.status(200).json({
            success: true,
            message: "Profile picture uploaded successfully",
            data: {
                avatar_url: s3Url,
                user: updatedUser
            }
        });

    } catch (error) {
        console.error("Error uploading profile picture:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const uploadDegreeDocs = async (req: Request, res: Response) => {
    try {
        const userId = req.user?._id;
        const files = req.files as Express.Multer.File[] | undefined;

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: "User not authenticated"
            });
        }

        if (!files || files.length === 0) {
            return res.status(400).json({
                success: false,
                message: "No files uploaded"
            });
        }

        // Upload each document to S3 under the doctor_degree_docs folder
        const uploadedUrls = await Promise.all(
            files.map((file) => uploadToS3(file, "doctor_degree_docs"))
        );

        // Append the new document URLs to the user's existing degree_images
        const existingUser = await User.findById(userId).select('degree_images');
        if (!existingUser) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        const updatedDegreeImages = [
            ...(existingUser.degree_images || []),
            ...uploadedUrls,
        ];

        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { degree_images: updatedDegreeImages },
            { new: true, runValidators: true }
        ).select('-password_hash');

        res.status(200).json({
            success: true,
            message: "Documents uploaded successfully",
            data: {
                degree_images: updatedDegreeImages,
                uploaded_urls: uploadedUrls,
                user: updatedUser
            }
        });

    } catch (error) {
        console.error("Error uploading degree documents:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

// Coordinator-only: force-reset another user's password. Returns the new plain-text password so the coordinator can share it with the user.
const resetUserPassword = async (req: Request, res: Response) => {
    try {
        const { userId } = req.params;
        const requestingUser = req.user;

        if (!requestingUser) {
            return res.status(401).json({ success: false, message: "User not authenticated" });
        }

        if (requestingUser.role !== 'coordinator' && requestingUser.role !== 'super_coordinator') {
            return res.status(403).json({ success: false, message: "Only coordinators can reset user passwords" });
        }

        const targetUser = await User.findById(userId);
        if (!targetUser) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const requesterHospitalIds = (requestingUser.hospital_id || []).map((id: any) => id.toString());
        const targetHospitalIds = (targetUser.hospital_id || []).map((id: any) => id.toString());
        const sharesHospital = targetHospitalIds.some((id: string) => requesterHospitalIds.includes(id));
        if (!sharesHospital) {
            return res.status(403).json({ success: false, message: "You can only reset passwords for users in your hospital" });
        }

        const lower = 'abcdefghjkmnpqrstuvwxyz';
        const upper = 'ABCDEFGHJKMNPQRSTUVWXYZ';
        const digits = '23456789';
        const all = lower + upper + digits;
        const pick = (set: string) => set.charAt(Math.floor(Math.random() * set.length));
        const seeded = [pick(lower), pick(upper), pick(digits)];
        const rest = Array.from({ length: 5 }, () => pick(all));
        const chars = [...seeded, ...rest];
        for (let i = chars.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [chars[i], chars[j]] = [chars[j]!, chars[i]!];
        }
        const newPassword = chars.join('');

        const saltRounds = 12;
        targetUser.password_hash = await bcrypt.hash(newPassword, saltRounds);
        await targetUser.save();

        res.status(200).json({
            success: true,
            message: "Password reset successfully",
            data: {
                userId: targetUser._id,
                email: targetUser.email,
                full_name: targetUser.full_name,
                new_password: newPassword,
            },
        });
    } catch (error) {
        console.error("Error resetting user password:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

export { addNewUser, getAllHospitalUsers, deleteUser, updateProfile, updateReportIdentification, updatePassword, uploadSignature, uploadAvatar, uploadDegreeDocs, resetUserPassword };