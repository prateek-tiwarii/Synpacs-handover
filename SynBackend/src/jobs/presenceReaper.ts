import { User } from "../models/authModel.js";
import { PresenceSession } from "../models/presenceSessionModel.js";
import { PRESENCE_STALE_MS } from "../controllers/presenceController.js";

const REAPER_INTERVAL_MS = 30_000;

let reaperTimer: NodeJS.Timeout | null = null;
let isSweeping = false;

const sweep = async () => {
  if (isSweeping) return;
  isSweeping = true;
  try {
    const cutoff = new Date(Date.now() - PRESENCE_STALE_MS);

    // Find sessions whose client stopped heartbeating beyond the grace window.
    // Limit batch size to protect the event loop on cold starts.
    const stale = await PresenceSession
      .find({ ended_at: null, last_heartbeat_at: { $lt: cutoff } })
      .limit(500);

    if (stale.length === 0) return;

    for (const session of stale) {
      const endedAt = session.last_heartbeat_at; // end at last known activity, not "now"
      const duration = endedAt.getTime() - session.started_at.getTime();

      await PresenceSession.updateOne(
        { _id: session._id, ended_at: null },
        {
          $set: {
            ended_at: endedAt,
            ended_by: 'reaper',
            duration_ms: Math.max(0, duration),
          },
        }
      );

      await User.updateOne(
        { _id: session.user_id, current_session_id: session._id },
        {
          $set: {
            presence_status: 'offline',
            current_session_id: null,
            last_presence_source: 'reaper',
          },
        }
      );
    }

    console.log(`[presence-reaper] closed ${stale.length} stale session(s)`);
  } catch (error) {
    console.error('[presence-reaper] sweep failed:', error);
  } finally {
    isSweeping = false;
  }
};

export const startPresenceReaper = () => {
  if (reaperTimer) return;
  reaperTimer = setInterval(sweep, REAPER_INTERVAL_MS);
  // Prevent the reaper from blocking process exit in tests / shutdown.
  if (typeof reaperTimer.unref === 'function') reaperTimer.unref();
  console.log(`[presence-reaper] started (interval ${REAPER_INTERVAL_MS}ms, grace ${PRESENCE_STALE_MS}ms)`);
};

export const stopPresenceReaper = () => {
  if (reaperTimer) {
    clearInterval(reaperTimer);
    reaperTimer = null;
  }
};
