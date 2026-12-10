import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// Lazy initialization - client created only when needed (after env vars are loaded)
let s3Client: S3Client | null = null;

const getS3Client = (): S3Client => {
    if (!s3Client) {
        const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
        const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
        const region = process.env.AWS_REGION || "ap-south-1";

        if (!accessKeyId || !secretAccessKey) {
            throw new Error("AWS credentials not configured. Please set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in your .env file");
        }

        s3Client = new S3Client({
            region,
            credentials: {
                accessKeyId,
                secretAccessKey,
            },
        });
    }
    return s3Client;
};

const uploadToS3 = async (
    file: Express.Multer.File,
    folder: string = "patient-docs"
): Promise<string> => {
    const bucketName = process.env.S3_BUCKET_NAME;
    const region = process.env.AWS_REGION || "ap-south-1";

    if (!bucketName) {
        throw new Error("S3_BUCKET_NAME not configured in environment variables");
    }

    const key = `${folder}/${Date.now()}-${file.originalname.replace(/\s+/g, '-')}`;

    const command = new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
        ACL: "public-read",
    });

    await getS3Client().send(command);

    // Return the S3 URL
    const s3Url = `https://${bucketName}.s3.${region}.amazonaws.com/${key}`;
    return s3Url;
};

// Generate a presigned URL for an S3 object (for secure access to files)
const getPresignedUrl = async (fileUrl: string, expiresIn: number = 3600): Promise<string> => {
    const bucketName = process.env.S3_BUCKET_NAME;

    if (!bucketName) {
        throw new Error("S3_BUCKET_NAME not configured in environment variables");
    }

    // Extract the key from the full S3 URL
    // URL format: https://bucket-name.s3.region.amazonaws.com/key
    const urlParts = fileUrl.split('.amazonaws.com/');
    if (urlParts.length !== 2) {
        throw new Error("Invalid S3 URL format");
    }
    const key = decodeURIComponent(urlParts[1] || "");

    const command = new GetObjectCommand({
        Bucket: bucketName,
        Key: key,
    });

    const signedUrl = await getSignedUrl(getS3Client(), command, { expiresIn });
    return signedUrl;
};

// Generate a presigned URL using just the S3 key (not full URL)
const getPresignedUrlByKey = async (s3Key: string, expiresIn: number = 3600): Promise<string> => {
    const bucketName = process.env.S3_BUCKET_NAME;

    if (!bucketName) {
        throw new Error("S3_BUCKET_NAME not configured in environment variables");
    }

    if (!s3Key) {
        throw new Error("S3 key is required");
    }

    const command = new GetObjectCommand({
        Bucket: bucketName,
        Key: s3Key,
    });

    const signedUrl = await getSignedUrl(getS3Client(), command, { expiresIn });
    return signedUrl;
};

// Upload to S3 with a custom bucket name
const uploadToS3WithBucket = async (
    file: Express.Multer.File,
    bucketName: string,
    folder: string = ""
): Promise<string> => {
    const region = process.env.AWS_REGION || "ap-south-1";

    if (!bucketName) {
        throw new Error("Bucket name is required");
    }

    const folderPrefix = folder ? `${folder}/` : "";
    const key = `${folderPrefix}${Date.now()}-${file.originalname.replace(/\s+/g, '-')}`;

    const command = new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
        ACL: "public-read",
    });

    await getS3Client().send(command);

    // Return the S3 URL
    const s3Url = `https://${bucketName}.s3.${region}.amazonaws.com/${key}`;
    return s3Url;
};

// Get S3 object as a stream (for binary data transfer)
const getObjectStream = async (s3Key: string, bucketOverride?: string) => {
    const bucketName = bucketOverride || process.env.S3_BUCKET_NAME;

    if (!bucketName) {
        throw new Error("S3_BUCKET_NAME not configured in environment variables");
    }

    if (!s3Key) {
        throw new Error("S3 key is required");
    }

    const command = new GetObjectCommand({
        Bucket: bucketName,
        Key: s3Key,
    });

    const response = await getS3Client().send(command);
    return {
        stream: response.Body,
        contentType: response.ContentType || 'application/dicom',
        contentLength: response.ContentLength,
    };
};

export { getS3Client, uploadToS3, uploadToS3WithBucket, getPresignedUrl, getPresignedUrlByKey, getObjectStream };
