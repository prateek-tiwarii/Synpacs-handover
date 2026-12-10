import type { Request, Response } from "express";
import { getPresignedUrlByKey, getObjectStream } from "../config/s3.js";
import { Readable } from "stream";

/**
 * Generate a presigned URL for an S3 object using its key
 * POST /api/v1/images/presigned-url
 * Body: { s3_key: "path/to/file.dcm" }
 */
const getPresignedImageUrl = async (req: Request, res: Response) => {
    try {
        const { s3_key } = req.body;

        if (!s3_key || typeof s3_key !== 'string') {
            return res.status(400).json({
                success: false,
                error: 's3_key is required and must be a string'
            });
        }

        const url = await getPresignedUrlByKey(s3_key);

        res.json({
            success: true,
            data: { url }
        });
    } catch (error) {
        console.error('Error generating presigned URL:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to generate presigned URL'
        });
    }
};

/**
 * Get DICOM image as binary data
 * POST /api/v1/images/binary
 * Body: { s3_key: "path/to/file.dcm" }
 * Returns binary DICOM file data
 */
const getDicomImage = async (req: Request, res: Response) => {
    try {
        // Get s3_key from request body
        const { s3_key } = req.body;

        if (!s3_key || typeof s3_key !== 'string') {
            return res.status(400).json({
                success: false,
                error: 's3_key is required and must be a string'
            });
        }

        const { stream, contentType, contentLength } = await getObjectStream(s3_key);

        if (!stream) {
            return res.status(404).json({
                success: false,
                error: 'Image not found'
            });
        }

        // Set appropriate headers for binary DICOM data
        res.set({
            'Content-Type': contentType,
            'Content-Length': contentLength,
            'Cache-Control': 'public, max-age=31536000', // Cache for 1 year (DICOM files don't change)
            'Access-Control-Allow-Origin': '*',
        });

        // Pipe the S3 stream directly to the response
        if (stream instanceof Readable) {
            stream.pipe(res);
        } else {
            // For web streams, convert to Node readable stream
            const nodeStream = Readable.fromWeb(stream as any);
            nodeStream.pipe(res);
        }
    } catch (error: any) {
        console.error('Error fetching DICOM image:', error);

        if (error.name === 'NoSuchKey') {
            return res.status(404).json({
                success: false,
                error: 'Image not found'
            });
        }

        res.status(500).json({
            success: false,
            error: 'Failed to fetch DICOM image'
        });
    }
};

export { getPresignedImageUrl, getDicomImage };
