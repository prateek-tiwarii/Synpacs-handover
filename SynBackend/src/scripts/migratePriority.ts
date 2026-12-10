/**
 * One-shot migration: collapse legacy DicomCase priority values
 *   - 'Critical' -> 'Critical'
 *   - anything else (Low, Normal, null, undefined, '') -> 'Routine'
 *
 * Run with: npx tsx src/scripts/migratePriority.ts
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { DicomCase } from '../models/dicomCaseModel.js';

dotenv.config();

async function main() {
    const uri = process.env.MONGO_URI;
    if (!uri) {
        console.error('MONGO_URI not set');
        process.exit(1);
    }

    await mongoose.connect(uri);
    console.log('[migratePriority] Connected to MongoDB');

    // Any priority that is not 'Critical' becomes 'Routine'
    const res = await DicomCase.updateMany(
        { priority: { $ne: 'Critical' } },
        { $set: { priority: 'Routine' } }
    );
    console.log(`[migratePriority] Updated ${res.modifiedCount} cases to 'Routine'`);

    // Keep explicit 'Critical' as-is (no-op, but verify count)
    const criticalCount = await DicomCase.countDocuments({ priority: 'Critical' });
    console.log(`[migratePriority] ${criticalCount} cases remain 'Critical'`);

    await mongoose.disconnect();
    console.log('[migratePriority] Done');
}

main().catch((err) => {
    console.error('[migratePriority] Failed:', err);
    process.exit(1);
});
