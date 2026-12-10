import type { Request, Response } from "express";
import Patient from "../models/patientModel.js";
import Doctor from "../models/doctorModel.js";
import { User } from "../models/authModel.js";
import PacImages from "../models/pacImagesModel.js";
import { uploadToS3, getPresignedUrl } from "../config/s3.js";
import { DicomCase } from "../models/dicomCaseModel.js";
import { DicomPatient } from "../models/dicomPatientModel.js";

const createNewPatient = async (req: Request, res: Response) => {
    try {
        const {
            name,
            email,
            phone,
            patient_id,
            patient_type,
            priority,
            time,
            sex,
            age,
            center,
            case_id,
            images_count,
            referring_doctor,
            accession_number,
            status,
            assigned_to
        } = req.body;

        const hospital_id = req.user?.hospital_id;
        const created_by = req.user?._id;

        // Validate required fields
        if (!name || !patient_id || !patient_type) {
            return res.status(400).json({
                success: false,
                message: "Missing required fields: name, patient_id, patient_type"
            });
        }

        if (!hospital_id) {
            return res.status(400).json({
                success: false,
                message: "Hospital ID not found in user session"
            });
        }

        // Check if patient_id already exists in this hospital
        const existingPatient = await Patient.findOne({
            patient_id,
            hospital_id
        });

        if (existingPatient) {
            return res.status(409).json({
                success: false,
                message: "Patient with this patient_id already exists in your hospital"
            });
        }

        // Create new patient
        const newPatient = new Patient({
            name,
            email,
            phone,
            hospital_id,
            patient_id,
            patient_type,
            priority: priority || 'Medium',
            time,
            sex,
            age,
            center,
            case_id,
            images_count: images_count || 0,
            referring_doctor,
            accession_number,
            status: status || 'Unreported',
            assigned_to,
            notes: [],
            docs: []
        });

        const savedPatient = await newPatient.save();

        res.status(201).json({
            success: true,
            message: "Patient created successfully",
            data: savedPatient
        });

    } catch (error) {
        console.error("Error creating patient:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const getAllPatients = async (req: Request, res: Response) => {
    try {
        const { active_hospital, page, limit } = req.body;
        const hospital_id = active_hospital || req.user?.hospital_id;

        if (!hospital_id) {
            return res.status(400).json({
                success: false,
                message: "Hospital ID not found in user session or request body"
            });
        }

        // Pagination parameters
        const pageNumber = parseInt(page) || 1;
        const pageSize = parseInt(limit) || 20;
        const skip = (pageNumber - 1) * pageSize;

        // Validate pagination parameters
        if (pageNumber < 1 || pageSize < 1) {
            return res.status(400).json({
                success: false,
                message: "Page and limit must be positive integers"
            });
        }

        // Get total count of patients for this hospital
        const totalPatients = await DicomCase.countDocuments({ hospital_id });

        // Fetch paginated patients for this hospital
        const patients = await DicomCase.find({ hospital_id })
            .skip(skip)
            .limit(pageSize)
            .lean();

        // Calculate pagination metadata
        const totalPages = Math.ceil(totalPatients / pageSize);
        const hasNextPage = pageNumber < totalPages;
        const hasPrevPage = pageNumber > 1;

        res.status(200).json({
            success: true,
            message: "Patients fetched successfully",
            count: patients.length,
            pagination: {
                currentPage: pageNumber,
                pageSize: pageSize,
                totalPatients: totalPatients,
                totalPages: totalPages,
                hasNextPage: hasNextPage,
                hasPrevPage: hasPrevPage
            },
            data: patients
        });

    } catch (error) {
        console.error("Error fetching patients:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const assignPatientToDoctor = async (req: Request, res: Response) => {
    try {
        const { doctor_id } = req.body;
        const { patient_id } = req.params;
        const coordinator_hospital_id = req.user?.hospital_id;
        const coordinator_id = req.user?._id;

        // Validate required fields
        if (!doctor_id || !patient_id) {
            return res.status(400).json({
                success: false,
                message: "Missing required fields: doctor_id and patient_id"
            });
        }

        if (!coordinator_hospital_id || !coordinator_id) {
            return res.status(400).json({
                success: false,
                message: "Hospital ID or User ID not found in session"
            });
        }

        // Check if patient exists and belongs to the same hospital
        const patient = await Patient.findById(patient_id);
        if (!patient) {
            return res.status(404).json({
                success: false,
                message: "Patient not found"
            });
        }

        if (!patient.hospital_id) {
            return res.status(400).json({
                success: false,
                message: "Patient hospital ID not found"
            });
        }

        if (patient.hospital_id.toString() !== coordinator_hospital_id.toString()) {
            return res.status(403).json({
                success: false,
                message: "You can only assign patients from your own hospital"
            });
        }

        // Check if doctor exists (from User model)
        const doctorUser = await User.findById(doctor_id);
        if (!doctorUser) {
            return res.status(404).json({
                success: false,
                message: "Doctor not found"
            });
        }

        // Verify doctor's role
        if (doctorUser.role !== 'doctor') {
            return res.status(400).json({
                success: false,
                message: "The specified user is not a doctor"
            });
        }

        // Check if doctor belongs to the same hospital
        if (doctorUser.hospital_id.toString() !== coordinator_hospital_id.toString()) {
            return res.status(403).json({
                success: false,
                message: "You can only assign doctors from your own hospital"
            });
        }

        // Find or create doctor profile in Doctor collection
        let doctorProfile = await Doctor.findOne({ doctor_id: doctor_id });

        if (!doctorProfile) {
            return res.status(404).json({
                success: false,
                message: "Doctor profile not found. Please ensure the doctor has been properly set up."
            });
        }

        // Check if patient is already assigned to this doctor
        const alreadyAssigned = doctorProfile.assignedPatients?.some(
            (assigned: any) => assigned.patient_id.toString() === patient_id.toString()
        );

        if (alreadyAssigned) {
            return res.status(409).json({
                success: false,
                message: "Patient is already assigned to this doctor"
            });
        }

        // Add patient to doctor's assignedPatients array
        doctorProfile.assignedPatients = doctorProfile.assignedPatients || [];
        doctorProfile.assignedPatients.push({
            patient_id: patient_id,
            assigned_on: new Date(),
            assigned_by: coordinator_id
        });

        await doctorProfile.save();

        // Update patient's assigned_to field
        patient.assigned_to = doctor_id;
        await patient.save();

        res.status(200).json({
            success: true,
            message: "Patient assigned to doctor successfully",
            data: {
                patient_id: patient._id,
                patient_name: patient.name,
                doctor_id: doctorUser._id,
                doctor_name: doctorUser.full_name,
                assigned_on: new Date()
            }
        });

    } catch (error) {
        console.error("Error assigning patient to doctor:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const getPatientById = async (req: Request, res: Response) => {
    try {
        const { patient_id } = req.params;
        const user = req.user;

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "User not authenticated"
            });
        }

        if (!patient_id) {
            return res.status(400).json({
                success: false,
                message: "Patient ID is required"
            });
        }

        // Find the patient with all data populated
        const patient = await Patient.findById(patient_id)
            .populate({
                path: 'assigned_to',
                select: 'full_name email role phone',
                strictPopulate: false
            })
            .populate({
                path: 'notes.created_by',
                select: 'full_name email',
                strictPopulate: false
            })
            .populate({
                path: 'docs.uploaded_by',
                select: 'full_name email role',
                strictPopulate: false
            })
            .populate({
                path: 'pac_images',
                strictPopulate: false
            })
            .lean();

        if (!patient) {
            return res.status(404).json({
                success: false,
                message: "Patient not found"
            });
        }

        // Get user's hospital IDs (it's an array)
        const userHospitalIds = user.hospital_id;

        if (!userHospitalIds || userHospitalIds.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Hospital ID not found in user session"
            });
        }

        // Check if patient belongs to one of user's hospitals
        const patientHospitalId = patient.hospital_id?.toString();
        const userHospitalIdStrings = userHospitalIds.map((id: any) => id.toString());
        const patientBelongsToUserHospital = userHospitalIdStrings.includes(patientHospitalId);

        if (!patientBelongsToUserHospital) {
            return res.status(403).json({
                success: false,
                message: "You do not have access to this patient"
            });
        }

        // Additional check for doctors: patient must be assigned to them
        if (user.role === 'doctor') {
            const assignedToId = patient.assigned_to?._id?.toString() || patient.assigned_to?.toString();
            const userId = user._id.toString();

            if (assignedToId !== userId) {
                return res.status(403).json({
                    success: false,
                    message: "This patient is not assigned to you"
                });
            }
        }

        // Format age (remove leading zeros)
        let formattedAge = patient.age;
        if (patient.age && typeof patient.age === 'string') {
            const match = patient.age.match(/^0*(\d+)([A-Z]*)$/);
            if (match && match[1] !== undefined) {
                formattedAge = match[1] + (match[2] || '');
            }
        }

        // Count PAC images
        const pacImagesCount = patient.dicom_cases?.length || 0;
        const dicomCasesCount = patient.dicom_cases?.length || 0;
        // Generate presigned URLs for all documents (1 hour expiry)
        let docsWithSignedUrls = patient.docs || [];
        if (docsWithSignedUrls.length > 0) {
            //@ts-ignore
            docsWithSignedUrls = await Promise.all(
                docsWithSignedUrls.map(async (doc: any) => {
                    if (!doc.file_url) {
                        return doc;
                    }
                    try {
                        const signedUrl = await getPresignedUrl(doc.file_url, 3600);
                        return {
                            ...doc,
                            signed_url: signedUrl
                        };
                    } catch (error) {
                        console.error("Error generating presigned URL for doc:", doc.file_url, error);
                        return doc;
                    }
                })
            );
        }

        const formattedPatient = {
            ...patient,
            assigned_to: patient.assigned_to || null,
            age: formattedAge,
            dicom_cases_count: dicomCasesCount,
            docs: docsWithSignedUrls
        };

        res.status(200).json({
            success: true,
            message: "Patient fetched successfully",
            data: formattedPatient
        });

    } catch (error) {
        console.error("Error fetching patient:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

/**
 * Resolve a Patient workflow doc from either a Patient _id or a DicomPatient _id.
 * Returns the Patient document (mongoose doc, not lean) or null.
 */
const resolvePatientDoc = async (id: string | undefined, opts?: { lean?: boolean; populate?: any }) => {
    if (!id) return null;
    // Try Patient collection first
    let patient = opts?.lean
        ? await Patient.findById(id).populate(opts?.populate || []).lean()
        : await Patient.findById(id);
    if (patient) return patient;

    // Fallback: treat id as DicomPatient _id and look up by pac_patinet_id
    const dicomPatient = await DicomPatient.findById(id).lean();
    if (!dicomPatient) return null;

    patient = opts?.lean
        ? await Patient.findOne({ pac_patinet_id: dicomPatient.patient_id }).populate(opts?.populate || []).lean()
        : await Patient.findOne({ pac_patinet_id: dicomPatient.patient_id });
    return patient || null;
};

/**
 * Find-or-create a Patient workflow doc for a given DicomPatient _id + hospital.
 */
const findOrCreatePatientDoc = async (dicomPatientId: string | undefined, hospitalId: string) => {
    if (!dicomPatientId) return null;
    const dicomPatient = await DicomPatient.findById(dicomPatientId).lean();
    if (!dicomPatient) return null;

    let patient = await Patient.findOne({ pac_patinet_id: dicomPatient.patient_id });
    if (patient) return patient;

    // Auto-create a minimal Patient doc
    patient = await Patient.create({
        pac_patinet_id: dicomPatient.patient_id,
        name: dicomPatient.name,
        dob: dicomPatient.date_of_birth,
        sex: dicomPatient.sex,
        hospital_id: hospitalId,
        notes: [],
        docs: [],
    });
    return patient;
};

const getPatientNotes = async (req: Request, res: Response) => {
    try {
        const { patient_id } = req.params;
        const user = req.user;

        if (!user) {
            return res.status(401).json({ success: false, message: "User not authenticated" });
        }

        const patient = await resolvePatientDoc(patient_id, {
            lean: true,
            populate: { path: 'notes.created_by', select: 'full_name email role', strictPopulate: false },
        });

        if (!patient) {
            // No patient doc yet — return empty notes (not an error)
            return res.status(200).json({ success: true, message: "No notes yet", data: [] });
        }

        // Check hospital access
        const userHospitalIds = (user.hospital_id || []).map((id: any) => id.toString());
        if (patient.hospital_id && !userHospitalIds.includes(patient.hospital_id?.toString())) {
            return res.status(403).json({ success: false, message: "You do not have access to this patient" });
        }

        res.status(200).json({
            success: true,
            message: "Notes fetched successfully",
            data: (patient as any).notes || []
        });
    } catch (error) {
        console.error("Error fetching patient notes:", error);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const addPatientNote = async (req: Request, res: Response) => {
    try {
        const { patient_id } = req.params;
        const { note, flag_type, hospital_id: reqHospitalId } = req.body;
        const user = req.user;

        if (!user) {
            return res.status(401).json({ success: false, message: "User not authenticated" });
        }

        if (!['coordinator', 'super_coordinator'].includes(user.role)) {
            return res.status(403).json({ success: false, message: "Only coordinators can add notes" });
        }

        if (!patient_id || !note || !flag_type) {
            return res.status(400).json({ success: false, message: "Missing required fields" });
        }

        const validFlagTypes = ['warning', 'error', 'info'];
        if (!validFlagTypes.includes(flag_type)) {
            return res.status(400).json({ success: false, message: "Invalid flag_type. Must be one of: warning, error, info" });
        }

        const userHospitalIds = (user.hospital_id || []).map((id: any) => id.toString());

        // Resolve or auto-create Patient doc (handles both Patient _id and DicomPatient _id)
        let patient = await resolvePatientDoc(patient_id) as any;
        if (!patient) {
            // Auto-create from DicomPatient
            const hospitalId = reqHospitalId || (userHospitalIds.length > 0 ? userHospitalIds[0] : null);
            if (!hospitalId) {
                return res.status(400).json({ success: false, message: "Hospital ID required" });
            }
            patient = await findOrCreatePatientDoc(patient_id, hospitalId);
            if (!patient) {
                return res.status(404).json({ success: false, message: "Patient not found" });
            }
        }

        if (patient.hospital_id && !userHospitalIds.includes(patient.hospital_id?.toString())) {
            return res.status(403).json({ success: false, message: "You do not have access to this patient" });
        }

        patient.notes = patient.notes || [];
        patient.notes.push({ note, flag_type, created_by: user._id } as any);
        await patient.save();

        // Re-fetch with populated created_by
        const updated = await Patient.findById(patient._id)
            .populate({ path: 'notes.created_by', select: 'full_name email role', strictPopulate: false })
            .lean();

        const addedNote = updated?.notes?.[updated.notes.length - 1];

        res.status(201).json({ success: true, message: "Note added successfully", data: addedNote });
    } catch (error) {
        console.error("Error adding patient note:", error);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const updatePatientNote = async (req: Request, res: Response) => {
    try {
        const { patient_id, note_id } = req.params;
        const { note, flag_type } = req.body;
        const user = req.user;

        if (!user) {
            return res.status(401).json({ success: false, message: "User not authenticated" });
        }

        if (!['coordinator', 'super_coordinator'].includes(user.role)) {
            return res.status(403).json({ success: false, message: "Only coordinators can edit notes" });
        }

        const patient = await resolvePatientDoc(patient_id) as any;
        if (!patient) {
            return res.status(404).json({ success: false, message: "Patient not found" });
        }

        const userHospitalIds = (user.hospital_id || []).map((id: any) => id.toString());
        if (patient.hospital_id && !userHospitalIds.includes(patient.hospital_id?.toString())) {
            return res.status(403).json({ success: false, message: "You do not have access to this patient" });
        }

        const existingNote = (patient.notes as any)?.id(note_id);
        if (!existingNote) {
            return res.status(404).json({ success: false, message: "Note not found" });
        }

        if (existingNote.created_by?.toString() !== user._id.toString()) {
            return res.status(403).json({ success: false, message: "You can only edit notes you created" });
        }

        if (note) existingNote.note = note;
        if (flag_type) {
            const validFlagTypes = ['warning', 'error', 'info'];
            if (!validFlagTypes.includes(flag_type)) {
                return res.status(400).json({ success: false, message: "Invalid flag_type" });
            }
            existingNote.flag_type = flag_type;
        }

        await patient.save();

        const updated = await Patient.findById(patient._id)
            .populate({ path: 'notes.created_by', select: 'full_name email role', strictPopulate: false })
            .lean();

        const updatedNote = (updated?.notes as any)?.find((n: any) => n._id.toString() === note_id);

        res.status(200).json({ success: true, message: "Note updated successfully", data: updatedNote });
    } catch (error) {
        console.error("Error updating patient note:", error);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const uploadPatientDocument = async (req: Request, res: Response) => {
    try {
        const { patient_id } = req.params;
        const { title, description } = req.body;
        const user = req.user;
        const file = req.file;

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "User not authenticated"
            });
        }

        if (!patient_id) {
            return res.status(400).json({
                success: false,
                message: "Patient ID is required"
            });
        }

        if (!title) {
            return res.status(400).json({
                success: false,
                message: "Document title is required"
            });
        }

        if (!file) {
            return res.status(400).json({
                success: false,
                message: "No file uploaded"
            });
        }

        const isPdf = file.mimetype === 'application/pdf';
        const isImage = file.mimetype?.startsWith('image/');
        if (!isPdf && !isImage) {
            return res.status(400).json({
                success: false,
                message: "Only PDF or image files are allowed"
            });
        }

        // Find the patient
        const patient = await Patient.findById(patient_id);

        if (!patient) {
            return res.status(404).json({
                success: false,
                message: "Patient not found"
            });
        }

        // Check if user has access to this patient's hospital
        const userHospitalIds = user.hospital_id;
        if (!userHospitalIds || userHospitalIds.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Hospital ID not found in user session"
            });
        }

        const patientHospitalId = patient.hospital_id?.toString();
        const userHospitalIdStrings = userHospitalIds.map((id: any) => id.toString());

        if (!userHospitalIdStrings.includes(patientHospitalId)) {
            return res.status(403).json({
                success: false,
                message: "You do not have access to this patient"
            });
        }

        // Upload file to S3
        const folder = `patient-docs/${patient_id}`;
        const fileUrl = await uploadToS3(file, folder);

        // Add document to patient
        const newDoc = {
            title,
            description: description || "",
            file_url: fileUrl,
            patient_id: patient._id,
            uploaded_by: user._id
        };

        patient.docs = patient.docs || [];
        patient.docs.push(newDoc as any);
        await patient.save();

        const saved = await Patient.findById(patient._id)
            .populate({ path: 'docs.uploaded_by', select: 'full_name email role', strictPopulate: false })
            .lean();
        const addedDoc = (saved?.docs as any)?.[saved!.docs!.length - 1];

        res.status(201).json({
            success: true,
            message: "Document uploaded successfully",
            data: addedDoc
        });

    } catch (error) {
        console.error("Error uploading patient document:", error);
        res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
};

const updatePatientDocument = async (req: Request, res: Response) => {
    try {
        const { patient_id, doc_id } = req.params;
        const { title, description } = req.body;
        const user = req.user;
        const file = req.file;

        if (!user) {
            return res.status(401).json({ success: false, message: "User not authenticated" });
        }

        const patient = await Patient.findById(patient_id);
        if (!patient) {
            return res.status(404).json({ success: false, message: "Patient not found" });
        }

        // Hospital access check
        const userHospitalIds = (user.hospital_id || []).map((id: any) => id.toString());
        if (!userHospitalIds.includes(patient.hospital_id?.toString())) {
            return res.status(403).json({ success: false, message: "You do not have access to this patient" });
        }

        const doc = (patient.docs as any)?.id(doc_id);
        if (!doc) {
            return res.status(404).json({ success: false, message: "Document not found" });
        }

        // Ownership check: only uploader (or super_coordinator) can edit
        const isOwner = doc.uploaded_by?.toString() === user._id.toString();
        const isSuper = user.role === 'super_coordinator';
        if (!isOwner && !isSuper) {
            return res.status(403).json({ success: false, message: "You can only edit documents you uploaded" });
        }

        if (title !== undefined) doc.title = title;
        if (description !== undefined) doc.description = description;

        if (file) {
            const folder = `patient-docs/${patient_id}`;
            doc.file_url = await uploadToS3(file, folder);
        }

        await patient.save();

        const updated = await Patient.findById(patient._id)
            .populate({ path: 'docs.uploaded_by', select: 'full_name email role', strictPopulate: false })
            .lean();
        const updatedDoc = (updated?.docs as any)?.find((d: any) => d._id.toString() === doc_id);

        res.status(200).json({ success: true, message: "Document updated successfully", data: updatedDoc });
    } catch (error) {
        console.error("Error updating patient document:", error);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const deletePatientDocument = async (req: Request, res: Response) => {
    try {
        const { patient_id, doc_id } = req.params;
        const user = req.user;

        if (!user) {
            return res.status(401).json({ success: false, message: "User not authenticated" });
        }

        const patient = await Patient.findById(patient_id);
        if (!patient) {
            return res.status(404).json({ success: false, message: "Patient not found" });
        }

        const userHospitalIds = (user.hospital_id || []).map((id: any) => id.toString());
        if (!userHospitalIds.includes(patient.hospital_id?.toString())) {
            return res.status(403).json({ success: false, message: "You do not have access to this patient" });
        }

        const doc = (patient.docs as any)?.id(doc_id);
        if (!doc) {
            return res.status(404).json({ success: false, message: "Document not found" });
        }

        if (doc.uploaded_by?.toString() !== user._id.toString()) {
            return res.status(403).json({ success: false, message: "You can only delete documents you uploaded" });
        }

        (patient.docs as any).pull({ _id: doc_id });
        await patient.save();

        res.status(200).json({ success: true, message: "Document deleted successfully" });
    } catch (error) {
        console.error("Error deleting patient document:", error);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const resolvePatientForCase = async (case_id: string | undefined, userHospitalIds: string[]) => {
    if (!case_id) return { error: { status: 400, message: "Case ID is required" } };
    const dicomCase = await DicomCase.findById(case_id).lean();
    if (!dicomCase) return { error: { status: 404, message: "Case not found" } };

    const caseHospitalId = dicomCase.hospital_id?.toString();
    if (!userHospitalIds.includes(caseHospitalId)) {
        return { error: { status: 403, message: "You do not have access to this case" } };
    }

    const dicomPatient = await DicomPatient.findById(dicomCase.patient_id).lean();
    if (!dicomPatient) return { error: { status: 404, message: "Patient record missing for case" } };

    let patient = await Patient.findOne({
        pac_patinet_id: dicomPatient.patient_id,
        hospital_id: dicomCase.hospital_id,
    });

    if (!patient) {
        patient = await Patient.create({
            pac_patinet_id: dicomPatient.patient_id,
            name: dicomPatient.name,
            dob: dicomPatient.date_of_birth,
            sex: dicomPatient.sex,
            hospital_id: dicomCase.hospital_id,
            dicom_cases: [dicomCase._id],
            docs: [],
            notes: [],
        });
    } else if (!patient.dicom_cases?.some((c: any) => c.toString() === dicomCase._id.toString())) {
        patient.dicom_cases = [...(patient.dicom_cases || []), dicomCase._id];
        await patient.save();
    }

    return { patient };
};

const getCaseDocuments = async (req: Request, res: Response) => {
    try {
        const { case_id } = req.params;
        const user = req.user;
        if (!user) return res.status(401).json({ success: false, message: "User not authenticated" });

        const userHospitalIds = (user.hospital_id || []).map((id: any) => id.toString());
        const { patient, error } = await resolvePatientForCase(case_id, userHospitalIds);
        if (error) return res.status(error.status).json({ success: false, message: error.message });

        const populated = await Patient.findById(patient!._id)
            .populate({ path: 'docs.uploaded_by', select: 'full_name email role', strictPopulate: false })
            .lean();

        const docs = await Promise.all((populated?.docs || []).map(async (doc: any) => {
            if (!doc.file_url) return doc;
            try {
                const signed_url = await getPresignedUrl(doc.file_url, 3600);
                return { ...doc, signed_url };
            } catch {
                return doc;
            }
        }));

        res.status(200).json({ success: true, data: docs });
    } catch (err) {
        console.error("Error fetching case documents:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const uploadCaseDocument = async (req: Request, res: Response) => {
    try {
        const { case_id } = req.params;
        const user = req.user;
        const file = req.file;
        if (!user) return res.status(401).json({ success: false, message: "User not authenticated" });
        if (!file) return res.status(400).json({ success: false, message: "No file uploaded" });

        const isPdf = file.mimetype === 'application/pdf';
        const isImage = file.mimetype?.startsWith('image/');
        if (!isPdf && !isImage) {
            return res.status(400).json({ success: false, message: "Only PDF or image files are allowed" });
        }

        const userHospitalIds = (user.hospital_id || []).map((id: any) => id.toString());
        const { patient, error } = await resolvePatientForCase(case_id, userHospitalIds);
        if (error) return res.status(error.status).json({ success: false, message: error.message });

        const folder = `patient-docs/${patient!._id}`;
        const fileUrl = await uploadToS3(file, folder);

        patient!.docs = patient!.docs || [];
        patient!.docs.push({
            title: file.originalname,
            description: "",
            file_url: fileUrl,
            patient_id: patient!._id,
            uploaded_by: user._id,
        } as any);
        await patient!.save();

        const saved = await Patient.findById(patient!._id)
            .populate({ path: 'docs.uploaded_by', select: 'full_name email role', strictPopulate: false })
            .lean();
        const addedDoc = (saved?.docs as any)?.[saved!.docs!.length - 1];

        res.status(201).json({ success: true, message: "Document uploaded", data: addedDoc });
    } catch (err) {
        console.error("Error uploading case document:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

const deleteCaseDocument = async (req: Request, res: Response) => {
    try {
        const { case_id, doc_id } = req.params;
        const user = req.user;
        if (!user) return res.status(401).json({ success: false, message: "User not authenticated" });

        const userHospitalIds = (user.hospital_id || []).map((id: any) => id.toString());
        const { patient, error } = await resolvePatientForCase(case_id, userHospitalIds);
        if (error) return res.status(error.status).json({ success: false, message: error.message });

        const doc = (patient!.docs as any)?.id(doc_id);
        if (!doc) return res.status(404).json({ success: false, message: "Document not found" });

        if (doc.uploaded_by?.toString() !== user._id.toString()) {
            return res.status(403).json({ success: false, message: "You can only delete documents you uploaded" });
        }

        (patient!.docs as any).pull({ _id: doc_id });
        await patient!.save();

        res.status(200).json({ success: true, message: "Document deleted" });
    } catch (err) {
        console.error("Error deleting case document:", err);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};

export { createNewPatient, getAllPatients, assignPatientToDoctor, getPatientById, getPatientNotes, addPatientNote, updatePatientNote, uploadPatientDocument, updatePatientDocument, deletePatientDocument, getCaseDocuments, uploadCaseDocument, deleteCaseDocument };
