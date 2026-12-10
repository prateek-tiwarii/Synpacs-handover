import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { DicomCase } from '../models/dicomCaseModel.js';
import { Report } from '../models/dicomReportModel.js';
import { PresenceSession } from '../models/presenceSessionModel.js';
import { User } from '../models/authModel.js';
import { Hospital } from '../models/hospitalModel.js';

type GroupBy = 'doctor' | 'center';

interface Bucket {
  id: string;
  name: string;
  hospital_ids?: string[];
  assigned: number;
  reported: number;
  unreported: number;
  drafted: number;
  reviewed: number;
  avg_tat_minutes: number | null;
  login_ms: number;
}

const toObjectId = (id: string | mongoose.Types.ObjectId) =>
  typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id;

const resolveHospitalScope = (req: Request, activeHospitals: unknown): mongoose.Types.ObjectId[] => {
  const userHospitalIds = Array.isArray(req.user?.hospital_id)
    ? req.user.hospital_id
    : req.user?.hospital_id
      ? [req.user.hospital_id]
      : [];
  const managed: string[] = userHospitalIds.map((id: any) => id.toString());

  if (Array.isArray(activeHospitals) && activeHospitals.length > 0) {
    const filtered = (activeHospitals as string[]).filter((id) => managed.includes(String(id)));
    return filtered.map((id) => toObjectId(id));
  }
  return managed.map((id) => toObjectId(id));
};

/**
 * Normalise a YYYY-MM-DD (or ISO) string into a Date boundary.
 * `end` is inclusive up to 23:59:59.999 of that day.
 */
const boundaryDates = (start?: string, end?: string) => {
  const range: { start?: Date; end?: Date } = {};
  if (start) range.start = new Date(`${start}T00:00:00.000Z`);
  if (end) range.end = new Date(`${end}T23:59:59.999Z`);
  return range;
};

const buildDateMatch = (field: string, start?: Date, end?: Date) => {
  if (!start && !end) return {};
  const m: Record<string, Date> = {};
  if (start) m.$gte = start;
  if (end) m.$lte = end;
  return { [field]: m };
};

const getPerformance = async (req: Request, res: Response) => {
  try {
    const {
      group_by = 'doctor',
      start_date,
      end_date,
      active_hospitals,
      doctor_ids,
    } = req.body as {
      group_by?: GroupBy;
      start_date?: string;
      end_date?: string;
      active_hospitals?: string[];
      doctor_ids?: string[];
    };

    const hospitalIds = resolveHospitalScope(req, active_hospitals);
    if (hospitalIds.length === 0) {
      return res.status(403).json({ success: false, message: 'No hospitals available for this user' });
    }

    const { start, end } = boundaryDates(start_date, end_date);
    const hospitalMatch = { hospital_id: { $in: hospitalIds } };

    // Optional doctor filter — only meaningful when grouping by doctor.
    const doctorObjectIds = (doctor_ids || []).filter(Boolean).map(toObjectId);
    const doctorFilter = doctorObjectIds.length > 0 ? { $in: doctorObjectIds } : null;

    // Pipelines run in parallel. Each returns [{ _id: <user|hospital>, count, ... }].
    // `_id` is the doctor when group_by='doctor', else the hospital.
    const groupKey = group_by === 'doctor' ? '$assigned_to' : '$hospital_id';

    const caseDateMatch = buildDateMatch('createdAt', start, end);
    const reportCreatedMatch = buildDateMatch('created_at', start, end);
    const reportReviewedMatch = buildDateMatch('reviewed_at', start, end);
    const reportSignedOffMatch = buildDateMatch('signed_off_at', start, end);
    const sessionStartMatch = buildDateMatch('started_at', start, end);

    // --- assigned: cases created in range that are assigned
    const assignedPipeline: any[] = [
      { $match: { ...hospitalMatch, ...caseDateMatch, assigned_to: { $ne: null } } },
    ];
    if (group_by === 'doctor' && doctorFilter) {
      assignedPipeline.push({ $match: { assigned_to: doctorFilter } });
    }
    assignedPipeline.push({ $group: { _id: groupKey, count: { $sum: 1 } } });

    // --- unreported: assigned cases in range that aren't signed off
    const unreportedPipeline: any[] = [
      {
        $match: {
          ...hospitalMatch,
          ...caseDateMatch,
          assigned_to: { $ne: null },
          $or: [{ reporting_status: { $ne: 'signed_off' } }, { reporting_status: null }],
        },
      },
    ];
    if (group_by === 'doctor' && doctorFilter) {
      unreportedPipeline.push({ $match: { assigned_to: doctorFilter } });
    }
    unreportedPipeline.push({ $group: { _id: groupKey, count: { $sum: 1 } } });

    // --- drafted: Report docs with drafted status in range, grouped by author
    const draftedGroupKey = group_by === 'doctor' ? '$created_by' : '$hospital_id';
    const draftedPipeline: any[] = [
      {
        $match: {
          ...hospitalMatch,
          ...reportCreatedMatch,
          reporting_status: 'drafted',
        },
      },
    ];
    if (group_by === 'doctor' && doctorFilter) {
      draftedPipeline.push({ $match: { created_by: doctorFilter } });
    }
    draftedPipeline.push({ $group: { _id: draftedGroupKey, count: { $sum: 1 } } });

    // --- reviewed: Report docs with reviewed_by set and reviewed_at in range
    const reviewedGroupKey = group_by === 'doctor' ? '$reviewed_by' : '$hospital_id';
    const reviewedPipeline: any[] = [
      {
        $match: {
          ...hospitalMatch,
          ...reportReviewedMatch,
          reviewed_by: { $ne: null },
        },
      },
    ];
    if (group_by === 'doctor' && doctorFilter) {
      reviewedPipeline.push({ $match: { reviewed_by: doctorFilter } });
    }
    reviewedPipeline.push({ $group: { _id: reviewedGroupKey, count: { $sum: 1 } } });

    // --- reported (signed off) + avg TAT from case.createdAt -> report.signed_off_at
    const signedOffGroupKey = group_by === 'doctor' ? '$signed_off_by' : '$hospital_id';
    const signedOffPipeline: any[] = [
      {
        $match: {
          ...hospitalMatch,
          ...reportSignedOffMatch,
          signed_off_by: { $ne: null },
        },
      },
      {
        $lookup: {
          from: 'dicom_cases',
          localField: 'case_id',
          foreignField: '_id',
          as: 'case_doc',
        },
      },
      { $unwind: { path: '$case_doc', preserveNullAndEmptyArrays: true } },
    ];
    if (group_by === 'doctor' && doctorFilter) {
      signedOffPipeline.push({ $match: { signed_off_by: doctorFilter } });
    }
    signedOffPipeline.push({
      $group: {
        _id: signedOffGroupKey,
        count: { $sum: 1 },
        tat_sum_ms: {
          $sum: {
            $cond: [
              { $and: ['$case_doc.createdAt', '$signed_off_at'] },
              { $subtract: ['$signed_off_at', '$case_doc.createdAt'] },
              0,
            ],
          },
        },
        tat_count: {
          $sum: {
            $cond: [
              { $and: ['$case_doc.createdAt', '$signed_off_at'] },
              1,
              0,
            ],
          },
        },
      },
    });

    // --- login time: PresenceSession sum of duration_ms over the range
    const loginGroupKey = group_by === 'doctor' ? '$user_id' : '$hospital_id';
    const loginPipeline: any[] = [
      { $match: { ...hospitalMatch, ...sessionStartMatch } },
    ];
    if (group_by === 'doctor' && doctorFilter) {
      loginPipeline.push({ $match: { user_id: doctorFilter } });
    }
    const nowMs = Date.now();
    loginPipeline.push({
      $group: {
        _id: loginGroupKey,
        total_ms: {
          $sum: {
            $cond: [
              { $ne: ['$duration_ms', null] },
              '$duration_ms',
              { $subtract: [nowMs, { $toLong: '$started_at' }] },
            ],
          },
        },
      },
    });

    const [assignedRows, unreportedRows, draftedRows, reviewedRows, signedOffRows, loginRows] =
      await Promise.all([
        DicomCase.aggregate(assignedPipeline),
        DicomCase.aggregate(unreportedPipeline),
        Report.aggregate(draftedPipeline),
        Report.aggregate(reviewedPipeline),
        Report.aggregate(signedOffPipeline),
        PresenceSession.aggregate(loginPipeline),
      ]);

    // --- Resolve dimension (doctor or center) list for the final table
    const buckets: Record<string, Bucket> = {};

    const ensure = (id: string, name: string) => {
      if (!buckets[id]) {
        buckets[id] = {
          id,
          name,
          assigned: 0,
          reported: 0,
          unreported: 0,
          drafted: 0,
          reviewed: 0,
          avg_tat_minutes: null,
          login_ms: 0,
        };
      }
      return buckets[id];
    };

    if (group_by === 'doctor') {
      const doctorQuery: any = { role: 'doctor', hospital_id: { $in: hospitalIds } };
      if (doctorObjectIds.length > 0) doctorQuery._id = { $in: doctorObjectIds };
      const doctors = await User.find(doctorQuery).select('_id full_name hospital_id');
      for (const doc of doctors) {
        const hospitalIdsForDoc = (doc.hospital_id as any[])?.map((h) => h.toString()) ?? [];
        const b = ensure(doc._id.toString(), doc.full_name);
        b.hospital_ids = hospitalIdsForDoc;
      }
    } else {
      const hospitals = await Hospital.find({ _id: { $in: hospitalIds } }).select('_id name');
      for (const h of hospitals) {
        ensure(h._id.toString(), (h as any).name ?? 'Unknown');
      }
    }

    const applyCount = (
      rows: Array<{ _id: any; count?: number; total_ms?: number; tat_sum_ms?: number; tat_count?: number }>,
      key: keyof Bucket,
    ) => {
      for (const row of rows) {
        if (!row._id) continue;
        const id = row._id.toString();
        const b = ensure(id, '');
        if (!b.name) b.name = 'Unknown';
        // @ts-ignore — numeric fields only
        b[key] = (b[key] as number) + (row.count ?? 0);
      }
    };

    applyCount(assignedRows as any, 'assigned');
    applyCount(unreportedRows as any, 'unreported');
    applyCount(draftedRows as any, 'drafted');
    applyCount(reviewedRows as any, 'reviewed');

    for (const row of signedOffRows as any[]) {
      if (!row._id) continue;
      const id = row._id.toString();
      const b = ensure(id, 'Unknown');
      b.reported += row.count ?? 0;
      if (row.tat_count > 0) {
        const avgMs = row.tat_sum_ms / row.tat_count;
        b.avg_tat_minutes = Math.round(avgMs / 60_000);
      }
    }

    for (const row of loginRows as any[]) {
      if (!row._id) continue;
      const id = row._id.toString();
      const b = ensure(id, 'Unknown');
      b.login_ms += row.total_ms ?? 0;
    }

    const data = Object.values(buckets).sort((a, b) => a.name.localeCompare(b.name));

    // Totals card values = sum across buckets (already scoped to range + hospitals)
    const totals = data.reduce(
      (acc, b) => {
        acc.assigned += b.assigned;
        acc.reported += b.reported;
        acc.unreported += b.unreported;
        acc.drafted += b.drafted;
        acc.reviewed += b.reviewed;
        return acc;
      },
      { assigned: 0, reported: 0, unreported: 0, drafted: 0, reviewed: 0 },
    );

    return res.status(200).json({
      success: true,
      message: 'Performance data fetched successfully',
      data,
      totals,
      meta: { group_by, start_date, end_date, hospital_count: hospitalIds.length },
    });
  } catch (error) {
    console.error('Error fetching performance:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
};

export { getPerformance };
