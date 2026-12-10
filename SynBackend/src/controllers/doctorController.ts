import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { User } from "../models/authModel.js";
import Doctor from "../models/doctorModel.js";
import Patient from "../models/patientModel.js";
import { getPresignedUrl, uploadToS3WithBucket } from "../config/s3.js";
import { derivePresenceStatus } from "./presenceController.js";

const check_health = (req: Request, res: Response) => {
    const date = Date.now()

    return {
        "msg": "Hello",
        date,
    }
}

const createNewDoctor = async (req: Request, res: Response) => {
    try {
        const {
            email,
            full_name,
            phone,
            speciality,
            qualification,
            medical_registration_number,
            scope,
            active_hospital,
            hospital_ids,
            availability,
            available_days,
            available_times,
            on_call,
            note,
            doctor_note,
            display_name,
            password: providedPassword
        } = req.body;
        const creatorHospitalIds = Array.isArray(req.user?.hospital_id)
            ? req.user.hospital_id
            : req.user?.hospital_id
            ? [req.user.hospital_id]
            : [];
        const creatorHospitalIdStrings = creatorHospitalIds.map((id: any) => id.toString());

        const resolvedHospitalIds: string[] = [];
        if (Array.isArray(hospital_ids) && hospital_ids.length > 0) {
            for (const hid of hospital_ids) {
                const hidStr = hid.toString();
                if (!creatorHospitalIdStrings.includes(hidStr)) {
                    return res.status(403).json({
                        success: false,
                        message: `Hospital ${hidStr} is not available for this user`
                    });
                }
                if (!resolvedHospitalIds.includes(hidStr)) {
                    resolvedHospitalIds.push(hidStr);
                }
            }
        } else if (active_hospital) {
            const activeStr = active_hospital.toString();
            if (!creatorHospitalIdStrings.includes(activeStr)) {
                return res.status(403).json({
                    success: false,
                    message: "Selected hospital is not available for this user"
                });
            }
            resolvedHospitalIds.push(activeStr);
        } else if (creatorHospitalIdStrings.length === 1) {
            resolvedHospitalIds.push(creatorHospitalIdStrings[0]);
        }

        const selectedHospitalId = resolvedHospitalIds.length > 0 ? resolvedHospitalIds[0] : null;
        const created_by = req.user?._id;

        const incomingDoctorPayload = {
            body_keys: Object.keys(req.body || {}),
            email,
            full_name,
            phone,
            speciality,
            qualification,
            medical_registration_number,
            scope,
            active_hospital,
            has_availability: Array.isArray(availability),
            availability_count: Array.isArray(availability) ? availability.length : 0,
            creator_hospital_ids: creatorHospitalIdStrings,
            selected_hospital_id: selectedHospitalId,
            created_by
        };
        console.log("createNewDoctor incoming request:", incomingDoctorPayload);

        if (!email || !full_name || !phone || !speciality || !qualification || !medical_registration_number || !scope) {
            return res.status(400).json({
                success: false,
                message: "Missing required fields: email, full_name, phone, speciality, qualification, medical_registration_number, scope"
            });
        }

        if (!selectedHospitalId) {
            return res.status(400).json({
                success: false,
                message: "Please provide active_hospital or hospital_ids to create doctor for a specific hospital"
            });
        }

        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "User with this email already exists"
            });
        }

        let password: string;
        if (typeof providedPassword === 'string' && providedPassword.trim().length >= 6) {
            password = providedPassword.trim();
        } else {
            const namePrefix = full_name.replace(/\s+/g, '').toLowerCase().slice(0, 4);
            const phoneSuffix = phone.replace(/\D/g, '').slice(-4);

            if (namePrefix.length < 4 || phoneSuffix.length < 4) {
                return res.status(400).json({
                    success: false,
                    message: "Name must have at least 4 characters and phone must have at least 4 digits (or provide a password at least 6 characters long)"
                });
            }

            password = `${namePrefix}${phoneSuffix}`;
        }

        const saltRounds = 12;
        const password_hash = await bcrypt.hash(password, saltRounds);

        const newUser = new User({
            email,
            password_hash,
            hospital_id: resolvedHospitalIds,
            full_name,
            phone,
            role: 'doctor',
            created_by,
            is_active: true,
            ...(display_name ? { display_name } : {})
        });

        const savedUser = await newUser.save();

        const formatTimeSlot = (slot: any): string | null => {
            if (typeof slot === 'string') return slot;
            if (slot && typeof slot === 'object' && slot.start && slot.end) {
                return `${slot.start}-${slot.end}`;
            }
            return null;
        };

        let formattedAvailability: Array<{
            available_days: string[];
            available_times: string[];
            on_call: boolean;
        }> = [];
        if (availability && Array.isArray(availability) && availability.length > 0) {
            formattedAvailability = availability.map((avail: any) => ({
                available_days: avail.available_days || [],
                available_times: (avail.available_times || [])
                    .map(formatTimeSlot)
                    .filter((t: string | null): t is string => !!t),
                on_call: avail.on_call || false
            }));
        } else if (Array.isArray(available_days) && Array.isArray(available_times)) {
            formattedAvailability = [{
                available_days,
                available_times: available_times
                    .map(formatTimeSlot)
                    .filter((t: string | null): t is string => !!t),
                on_call: !!on_call
            }];
        }

        const newDoctor = new Doctor({
            doctor_id: savedUser._id,
            speciality,
            qualification,
            medical_registration_number,
            scope,
            availability: formattedAvailability,
            assignedPatients: [],
            ...((note || doctor_note) ? { note: note ?? doctor_note } : {})
        });

        let savedDoctor;
        try {
            savedDoctor = await newDoctor.save();
        } catch (doctorError) {
            await User.findByIdAndDelete(savedUser._id);
            console.error("Error saving doctor, user deleted:", doctorError);
            return res.status(500).json({
                success: false,
                message: "Failed to create doctor profile",
                error: doctorError instanceof Error ? doctorError.message : "Unknown error"
            });
        }

        const doctorResponse = {
            user: {
                _id: savedUser._id,
                email: savedUser.email,
                full_name: savedUser.full_name,
                phone: savedUser.phone,
                role: savedUser.role,
                hospital_id: savedUser.hospital_id,
                created_by: savedUser.created_by,
                is_active: savedUser.is_active,
                createdAt: savedUser.createdAt,
                updatedAt: savedUser.updatedAt
            },
            doctor: {
                _id: savedDoctor._id,
                doctor_id: savedDoctor.doctor_id,
                speciality: savedDoctor.speciality,
                availability: savedDoctor.availability,
                createdAt: savedDoctor.createdAt,
                updatedAt: savedDoctor.updatedAt
            }
        };

        res.status(201).json({
            success: true,
            message: "Doctor created successfully",
            data: doctorResponse
        });

    } catch (error) {
        console.error("Error creating doctor:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const getAllDoctors = async (req: Request, res: Response) => {
    try {
        const { active_hospital } = req.body;
        const hospital_id = active_hospital || req.user?.hospital_id;

        const doctors = await User.find({ role: 'doctor', hospital_id: hospital_id });

        res.status(200).json({
            success: true,
            message: "Doctors fetched successfully",
            data: doctors
        });

    } catch (error) {
        console.error("Error fetching doctors:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const getAssignedPatients = async (req: Request, res: Response) => {
    try {
        const doctor_user_id = req.user?._id;
        const hospital_id = req.user?.hospital_id;

        if (!doctor_user_id) {
            return res.status(401).json({
                success: false,
                message: "User not authenticated"
            });
        }

        if (!hospital_id) {
            return res.status(400).json({
                success: false,
                message: "Hospital ID not found in user session"
            });
        }

        const patients = await Patient.find({
            assigned_to: doctor_user_id,
            hospital_id: hospital_id,
        }).select('-notes').sort({ createdAt: -1 });

        // Generate signed URLs for patient documents
        const patientsWithSignedUrls = await Promise.all(
            patients.map(async (patient) => {
                const patientObj = patient.toObject();

                if (patientObj.docs && patientObj.docs.length > 0) {
                    const docsWithSignedUrls = await Promise.all(
                        patientObj.docs.map(async (doc: any) => {
                            if (doc.file_url) {
                                try {
                                    const signed_url = await getPresignedUrl(doc.file_url);
                                    return { ...doc, signed_url };
                                } catch (error) {
                                    console.error(`Error generating signed URL for doc ${doc._id}:`, error);
                                    return { ...doc, signed_url: null };
                                }
                            }
                            return { ...doc, signed_url: null };
                        })
                    );
                    return { ...patientObj, docs: docsWithSignedUrls };
                }

                return patientObj;
            })
        );

        res.status(200).json({
            success: true,
            message: "Assigned patients fetched successfully",
            count: patientsWithSignedUrls.length,
            data: patientsWithSignedUrls
        });

    } catch (error) {
        console.error("Error fetching assigned patients:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const getAvailableDoctors = async (req: Request, res: Response) => {
    try {
        const { active_hospital } = req.body;
        const hospital_id = active_hospital || req.user?.hospital_id;

        if (!hospital_id) {
            return res.status(400).json({
                success: false,
                message: "Hospital ID not found in user session or request body"
            });
        }

        const allDoctors = await User.find({ hospital_id: hospital_id, role: 'doctor' });

        const doctorIds = allDoctors.map(d => d._id);
        const doctorDetails = await Doctor.find({ doctor_id: { $in: doctorIds } }).select('doctor_id availability speciality qualification scope note');
        const doctorDetailsMap = new Map(doctorDetails.map(d => [d.doctor_id.toString(), d]));

        const data = allDoctors.map(user => ({
            ...user.toObject(),
            doctor_details: doctorDetailsMap.get(user._id.toString()) ?? null,
            presence_status: derivePresenceStatus(user.last_seen_at ?? null, user.presence_status),
            last_seen_at: user.last_seen_at ?? null,
        }));

        res.status(200).json({
            success: true,
            message: "Available doctors fetched successfully",
            data,
        });

    } catch (error) {
        console.error("Error fetching available doctors:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const uploadSignature = async (req: Request, res: Response) => {
    try {
        const doctor_user_id = req.user?._id;

        if (!doctor_user_id) {
            return res.status(401).json({
                success: false,
                message: "User not authenticated"
            });
        }

        const file = req.file;
        if (!file) {
            return res.status(400).json({
                success: false,
                message: "Signature file is required"
            });
        }

        // Validate file type (only allow images)
        const allowedMimeTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
        if (!allowedMimeTypes.includes(file.mimetype)) {
            return res.status(400).json({
                success: false,
                message: "Invalid file type. Only PNG, JPEG, and WebP images are allowed"
            });
        }

        // Find the doctor profile
        const doctor = await Doctor.findOne({ doctor_id: doctor_user_id });
        if (!doctor) {
            return res.status(404).json({
                success: false,
                message: "Doctor profile not found"
            });
        }

        // Upload to S3 in doctor_data bucket under signature folder
        const signatureUrl = await uploadToS3WithBucket(file, 'doctor-data-47', 'signature');

        // Update doctor profile with signature URL
        doctor.signature_url = signatureUrl;
        await doctor.save();

        res.status(200).json({
            success: true,
            message: "Signature uploaded successfully",
            data: {
                signature_url: signatureUrl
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

// Coordinator-only: upload a signature for another doctor (used during doctor creation).
const uploadSignatureForDoctor = async (req: Request, res: Response) => {
    try {
        const { doctor_user_id } = req.params;

        if (!doctor_user_id) {
            return res.status(400).json({ success: false, message: "doctor_user_id is required" });
        }

        const file = req.file;
        if (!file) {
            return res.status(400).json({ success: false, message: "Signature file is required" });
        }

        const allowedMimeTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
        if (!allowedMimeTypes.includes(file.mimetype)) {
            return res.status(400).json({
                success: false,
                message: "Invalid file type. Only PNG, JPEG, and WebP images are allowed"
            });
        }

        const doctor = await Doctor.findOne({ doctor_id: doctor_user_id });
        if (!doctor) {
            return res.status(404).json({ success: false, message: "Doctor profile not found" });
        }

        const signatureUrl = await uploadToS3WithBucket(file, 'doctor-data-47', 'signature');
        doctor.signature_url = signatureUrl;
        await doctor.save();

        res.status(200).json({
            success: true,
            message: "Signature uploaded successfully",
            data: { signature_url: signatureUrl, doctor_user_id }
        });
    } catch (error) {
        console.error("Error uploading signature for doctor:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const getPatientsByCenter = async (req: Request, res: Response) => {
    try {
        const { center_id } = req.params;

        if (!center_id) {
            return res.status(400).json({
                success: false,
                message: "Center ID is required"
            });
        }

        
        const patients = await Patient.find({ hospital_id: center_id })
            .select('-notes')
            .sort({ createdAt: -1 });

        if (!patients || patients.length === 0) {
            return res.status(404).json({
                success: false,
                message: "No patients found for this center"
            });
        }

       
        const patientsWithSignedUrls = await Promise.all(
            patients.map(async (patient) => {
                const patientObj = patient.toObject();

                if (patientObj.docs && patientObj.docs.length > 0) {
                    const docsWithSignedUrls = await Promise.all(
                        patientObj.docs.map(async (doc: any) => {
                            if (doc.file_url) {
                                try {
                                    const signed_url = await getPresignedUrl(doc.file_url);
                                    return { ...doc, signed_url };
                                } catch (error) {
                                    console.error(`Error generating signed URL for doc ${doc._id}:`, error);
                                    return { ...doc, signed_url: null };
                                }
                            }
                            return { ...doc, signed_url: null };
                        })
                    );
                    return { ...patientObj, docs: docsWithSignedUrls };
                }

                return patientObj;
            })
        );

        res.status(200).json({
            success: true,
            message: "Patients fetched successfully",
            count: patientsWithSignedUrls.length,
            data: patientsWithSignedUrls
        });

    } catch (error) {
        console.error("Error fetching patients by center:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const updateDoctorNote = async (req: Request, res: Response) => {
    try {
        const { doctor_user_id } = req.params;
        const { note } = req.body;

        const updated = await Doctor.findOneAndUpdate(
            { doctor_id: doctor_user_id },
            { note: note ?? null },
            { new: true }
        );

        if (!updated) {
            return res.status(404).json({ success: false, message: "Doctor not found" });
        }

        res.status(200).json({ success: true, message: "Note updated", data: updated });
    } catch (error) {
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

export { check_health, createNewDoctor, getAllDoctors, getAssignedPatients, getAvailableDoctors, uploadSignature, uploadSignatureForDoctor, getPatientsByCenter, updateDoctorNote }