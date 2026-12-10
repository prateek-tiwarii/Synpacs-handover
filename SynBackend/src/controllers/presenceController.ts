import type { Request, Response } from "express";
import mongoose from "mongoose";
import { User } from "../models/authModel.js";
import { PresenceSession } from "../models/presenceSessionModel.js";

export const PRESENCE_ONLINE_MS = 60_000;   // seen <60s ago -> online
export const PRESENCE_AWAY_MS = 120_000;    // seen <120s ago -> away; else offline
export const PRESENCE_STALE_MS = 120_000;   // reaper grace window

export const derivePresenceStatus = (
  lastSeenAt: Date | null | undefined,
  storedStatus: 'online' | 'away' | 'offline' | undefined
): 'online' | 'away' | 'offline' => {
  if (!lastSeenAt) return 'offline';
  const age = Date.now() - new Date(lastSeenAt).getTime();
  if (age < PRESENCE_ONLINE_MS) return 'online';
  if (age < PRESENCE_AWAY_MS) return 'away';
  return storedStatus === 'offline' ? 'offline' : 'offline';
};

const heartbeat = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user?._id) {
      return res.status(401).json({ success: false, message: 'Unauthenticated' });
    }

    // Only doctors participate in session tracking; others get a cheap ack
    // so the client hook can be role-agnostic without branching on the server.
    if (user.role !== 'doctor') {
      return res.status(200).json({
        success: true,
        presence_status: 'online',
        server_time: new Date().toISOString(),
        tracked: false,
      });
    }

    const now = new Date();
    const userId = user._id;
    const hospitalId = Array.isArray(user.hospital_id) ? user.hospital_id[0] ?? null : user.hospital_id ?? null;

    // Atomically ensure a session exists. Only open a new one when the user
    // currently has no active session — avoids duplicate sessions under
    // concurrent heartbeats from multiple tabs.
    const existing = await User.findOneAndUpdate(
      { _id: userId, current_session_id: { $ne: null } },
      {
        $set: {
          presence_status: 'online',
          last_seen_at: now,
          last_presence_source: 'heartbeat',
        },
      },
      { new: true }
    );

    let sessionId: mongoose.Types.ObjectId | null = existing?.current_session_id ?? null;

    if (!existing) {
      // No active session — create one, then attach. Guard with a filter so
      // that if another tab won the race we don't stomp its session.
      const session = await PresenceSession.create({
        user_id: userId,
        hospital_id: hospitalId,
        role: user.role,
        started_at: now,
        last_heartbeat_at: now,
      });

      const attached = await User.findOneAndUpdate(
        { _id: userId, current_session_id: null },
        {
          $set: {
            presence_status: 'online',
            last_seen_at: now,
            current_session_id: session._id,
            last_presence_source: 'heartbeat',
          },
        },
        { new: true }
      );

      if (attached) {
        sessionId = session._id;
      } else {
        // Lost the race — discard the orphan session and re-read the winner's id.
        await PresenceSession.deleteOne({ _id: session._id });
        const winner = await User.findById(userId).select('current_session_id');
        sessionId = winner?.current_session_id ?? null;
        if (sessionId) {
          await PresenceSession.updateOne(
            { _id: sessionId, ended_at: null },
            { $set: { last_heartbeat_at: now } }
          );
          await User.updateOne(
            { _id: userId },
            { $set: { presence_status: 'online', last_seen_at: now, last_presence_source: 'heartbeat' } }
          );
        }
      }
    } else if (sessionId) {
      await PresenceSession.updateOne(
        { _id: sessionId, ended_at: null },
        { $set: { last_heartbeat_at: now } }
      );
    }

    return res.status(200).json({
      success: true,
      presence_status: 'online',
      session_id: sessionId,
      server_time: now.toISOString(),
      tracked: true,
    });
  } catch (error) {
    console.error('Error recording heartbeat:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during heartbeat',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
};

const markOffline = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user?._id) {
      return res.status(401).json({ success: false, message: 'Unauthenticated' });
    }

    const now = new Date();

    if (user.role !== 'doctor') {
      return res.status(200).json({ success: true, tracked: false });
    }

    const fresh = await User.findById(user._id).select('current_session_id');
    const sessionId = fresh?.current_session_id ?? null;

    if (sessionId) {
      const session = await PresenceSession.findOne({ _id: sessionId, ended_at: null });
      if (session) {
        session.ended_at = now;
        session.ended_by = 'logout';
        session.duration_ms = now.getTime() - session.started_at.getTime();
        await session.save();
      }
    }

    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          presence_status: 'offline',
          current_session_id: null,
          last_presence_source: 'logout',
        },
      }
    );

    return res.status(200).json({ success: true, tracked: true });
  } catch (error) {
    console.error('Error marking offline:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error during offline mark',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
};

const getDoctorPresence = async (req: Request, res: Response) => {
  try {
    const hospitalId = (req.query.hospital_id as string | undefined)
      || (Array.isArray(req.user?.hospital_id) ? req.user?.hospital_id[0] : req.user?.hospital_id);

    if (!hospitalId) {
      return res.status(400).json({
        success: false,
        message: 'hospital_id required',
      });
    }

    const doctors = await User
      .find({ role: 'doctor', hospital_id: hospitalId })
      .select('_id presence_status last_seen_at');

    const data = doctors.map((d) => ({
      doctor_id: d._id,
      presence_status: derivePresenceStatus(d.last_seen_at ?? null, d.presence_status),
      last_seen_at: d.last_seen_at ?? null,
    }));

    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error('Error fetching doctor presence:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
};

const getSessionHistory = async (req: Request, res: Response) => {
  try {
    const { doctor_id, from, to, limit } = req.query as Record<string, string | undefined>;

    if (!doctor_id) {
      return res.status(400).json({ success: false, message: 'doctor_id is required' });
    }

    const match: Record<string, any> = { user_id: new mongoose.Types.ObjectId(doctor_id) };
    if (from || to) {
      match.started_at = {};
      if (from) match.started_at.$gte = new Date(from);
      if (to) match.started_at.$lte = new Date(to);
    }

    const pageSize = Math.min(Math.max(parseInt(limit || '100', 10) || 100, 1), 500);

    const sessions = await PresenceSession
      .find(match)
      .sort({ started_at: -1 })
      .limit(pageSize);

    const now = Date.now();
    let totalMs = 0;
    for (const s of sessions) {
      if (s.duration_ms != null) {
        totalMs += s.duration_ms;
      } else if (!s.ended_at) {
        totalMs += Math.max(0, now - s.started_at.getTime());
      }
    }

    return res.status(200).json({
      success: true,
      count: sessions.length,
      total_online_ms: totalMs,
      data: sessions,
    });
  } catch (error) {
    console.error('Error fetching session history:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
};

export { heartbeat, markOffline, getDoctorPresence, getSessionHistory };
