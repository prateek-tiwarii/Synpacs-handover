import type { Request, Response } from "express";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getS3Client } from "../config/s3.js";
import { DicomInstance } from "../models/dicomInstanceModel.js";
import { Readable } from "stream";

const getInstanceDicomUrlByUid = async (req: Request, res: Response) => {
    const { instance_uid } = req.params;

    try {
        // Find instance in MongoDB
        const instance = await DicomInstance.findOne({ instance_uid });

        if (!instance) {
            res.status(404).json({ error: "Instance not found" });
            return;
        }

        const { bucket, key } = instance.storage;

        if (!bucket || !key) {
            res.status(400).json({ error: "Instance storage information is incomplete" });
            return;
        }

        // Get the file from S3 using instance's storage bucket and key
        const command = new GetObjectCommand({
            Bucket: bucket,
            Key: key,
        });

        const s3Response = await getS3Client().send(command);

        if (!s3Response.Body) {
            res.status(500).json({ error: "Failed to retrieve file from storage" });
            return;
        }

        // Set appropriate headers - Force application/dicom for Cornerstone compatibility
        res.setHeader("Content-Type", "application/dicom");

        if (s3Response.ContentLength) {
            res.setHeader("Content-Length", s3Response.ContentLength);
        }

        // Allow CORS for DICOM viewers
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Type");

        // Stream the file as-is
        const stream = s3Response.Body as Readable;
        stream.pipe(res);

    } catch (error) {
        console.error("Error fetching DICOM instance:", error);
        res.status(500).json({ error: "Failed to fetch DICOM file" });
    }
}

export { getInstanceDicomUrlByUid }
