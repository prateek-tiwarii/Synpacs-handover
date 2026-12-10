import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Skeleton } from '@/components/ui/skeleton';
import { Stethoscope, X, Clock, Phone, ExternalLink } from 'lucide-react';
import { apiService } from '@/lib/api';
import { cn } from '@/lib/utils';

type PresenceStatus = 'online' | 'away' | 'offline';

interface Availability {
  available_days: string[];
  available_times: string[];
  on_call: boolean;
}

interface DoctorDetails {
  speciality: string;
  availability: Availability[];
  note: string | null;
}

interface Doctor {
  _id: string;
  full_name: string;
  email: string;
  is_active: boolean;
  doctor_details: DoctorDetails | null;
  phone: string;
  presence_status?: PresenceStatus;
  last_seen_at?: string | null;
}

interface DoctorResponse {
  success: boolean;
  message: string;
  count: number;
  data: Doctor[];
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const POLL_INTERVAL_MS = 15_000;

const getInitials = (name: string) =>
  name
    .split(' ')
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();

const AVATAR_COLORS = [
  'bg-slate-100 text-slate-600',
  'bg-blue-50 text-blue-600',
  'bg-violet-50 text-violet-600',
  'bg-emerald-50 text-emerald-600',
  'bg-amber-50 text-amber-600',
  'bg-rose-50 text-rose-600',
];

const avatarColor = (id: string) =>
  AVATAR_COLORS[id.charCodeAt(id.length - 1) % AVATAR_COLORS.length];

const statusRank: Record<PresenceStatus, number> = { online: 0, away: 1, offline: 2 };

const DoctorAvailablity = ({ isOpen, onClose }: Props) => {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);

  const fetchAvailableDoctors = useCallback(async () => {
    try {
      const response = (await apiService.getAvailableDoctors()) as DoctorResponse;
      if (!mountedRef.current) return;
      if (response.success) {
        setDoctors(response.data || []);
      }
    } catch (error) {
      console.error('Failed to fetch available doctors:', error);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Poll only while the panel is open AND tab is visible — battery / network win.
  useEffect(() => {
    if (!isOpen) return;

    let timer: ReturnType<typeof setInterval> | null = null;

    const start = () => {
      if (timer) return;
      fetchAvailableDoctors();
      timer = setInterval(fetchAvailableDoctors, POLL_INTERVAL_MS);
    };

    const stop = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        start();
      } else {
        stop();
      }
    };

    if (document.visibilityState === 'visible') start();
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isOpen, fetchAvailableDoctors]);

  const statusOf = (d: Doctor): PresenceStatus => d.presence_status ?? 'offline';

  const sorted = [...doctors].sort((a, b) => {
    const r = statusRank[statusOf(a)] - statusRank[statusOf(b)];
    if (r !== 0) return r;
    return a.full_name.localeCompare(b.full_name);
  });

  const onlineDoctors = sorted.filter((d) => statusOf(d) === 'online');
  const awayDoctors = sorted.filter((d) => statusOf(d) === 'away');
  const offlineDoctors = sorted.filter((d) => statusOf(d) === 'offline');

  return (
    <div
      className={cn(
        'shrink-0 overflow-hidden transition-all duration-300 ease-in-out',
        isOpen ? 'w-[268px]' : 'w-0',
      )}
    >
      {/* Inner panel — always full width so content doesn't collapse mid-animation */}
      <div className="w-[268px] h-full flex flex-col bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-2">
            <Stethoscope className="h-3.5 w-3.5 text-slate-500" />
            <span className="text-xs font-semibold text-slate-700">Doctor Status</span>
            {!loading && (
              <span className="text-[10px] text-slate-400">
                {onlineDoctors.length} online
              </span>
            )}
          </div>
          <div className="flex items-center gap-0.5">
            <Link
              to="/manage-users"
              title="Manage users"
              className="p-1 rounded-md hover:bg-gray-100 text-slate-400 hover:text-slate-600 transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <button
              onClick={onClose}
              className="p-1 rounded-md hover:bg-gray-100 text-slate-400 hover:text-slate-600 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-3 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-2.5">
                  <Skeleton className="h-7 w-7 rounded-full shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3 w-24 rounded" />
                    <Skeleton className="h-2.5 w-16 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : doctors.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-2 text-slate-400 px-4 py-8">
              <Stethoscope className="h-6 w-6 opacity-30" />
              <p className="text-xs text-center">No doctors available</p>
            </div>
          ) : (
            <div className="p-2 space-y-3">
              {onlineDoctors.length > 0 && (
                <section>
                  <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wider px-1 mb-1.5">
                    Online
                  </p>
                  <div className="space-y-0.5">
                    {onlineDoctors.map((doc) => (
                      <DoctorRow key={doc._id} doctor={doc} status="online" />
                    ))}
                  </div>
                </section>
              )}

              {awayDoctors.length > 0 && (
                <section>
                  <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wider px-1 mb-1.5">
                    Away
                  </p>
                  <div className="space-y-0.5">
                    {awayDoctors.map((doc) => (
                      <DoctorRow key={doc._id} doctor={doc} status="away" />
                    ))}
                  </div>
                </section>
              )}

              {offlineDoctors.length > 0 && (
                <section>
                  <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wider px-1 mb-1.5">
                    Offline
                  </p>
                  <div className="space-y-0.5">
                    {offlineDoctors.map((doc) => (
                      <DoctorRow key={doc._id} doctor={doc} status="offline" />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ─── Doctor row ─────────────────────────────────────────────────────── */

const STATUS_DOT: Record<PresenceStatus, string> = {
  online: 'bg-emerald-500',
  away: 'bg-amber-400',
  offline: 'bg-slate-300',
};

const DoctorRow = ({ doctor, status }: { doctor: Doctor; status: PresenceStatus }) => {
  const avail = doctor.doctor_details?.availability?.[0];
  const note = doctor.doctor_details?.note ?? '';

  return (
    <div className="group flex items-start gap-2 px-1.5 py-1.5 rounded-lg hover:bg-gray-50 transition-colors">
      {/* Avatar + status dot */}
      <div className="relative shrink-0">
        <div
          className={cn(
            'h-7 w-7 rounded-full flex items-center justify-center text-[10px] font-semibold',
            avatarColor(doctor._id),
          )}
        >
          {getInitials(doctor.full_name)}
        </div>
        <span
          className={cn(
            'absolute -bottom-px -right-px h-2 w-2 rounded-full border border-white',
            STATUS_DOT[status],
          )}
        />
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1 flex-wrap">
          <p className="text-[11px] font-medium text-slate-800 truncate leading-tight">
            {doctor.full_name}
          </p>
          {avail?.on_call && (
            <span className="text-[9px] font-medium px-1 py-px rounded bg-amber-50 text-amber-600 border border-amber-200 shrink-0 leading-tight">
              On Call
            </span>
          )}
        </div>

        {doctor.doctor_details?.speciality && (
          <p className="text-[10px] text-slate-400 truncate leading-tight">
            {doctor.doctor_details.speciality}
          </p>
        )}

        {/* Note (read-only) */}
        {note && (
          <p className="mt-0.5 text-[10px] text-slate-500 leading-snug line-clamp-2 italic">
            {note}
          </p>
        )}

        <div className="flex items-center gap-2 mt-0.5">
          {doctor.phone && (
            <span className="flex items-center gap-0.5 text-[9px] text-slate-400">
              <Phone className="h-2 w-2" />
              {doctor.phone}
            </span>
          )}
          {avail?.available_times?.length ? (
            <span className="flex items-center gap-0.5 text-[9px] text-slate-400">
              <Clock className="h-2 w-2" />
              {avail.available_times[0]}
              {avail.available_times.length > 1 && ` +${avail.available_times.length - 1}`}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default DoctorAvailablity;
