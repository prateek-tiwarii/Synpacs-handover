import { useEffect, useMemo, useState } from 'react';
import { Search, Building2 } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';

import { apiService } from '@/lib/api';
import { DataTable } from '@/components/common/DataTable';

interface Institution {
  id: string;
  name: string;
  email: string;
  phone: string;
  subscription?: string;
}

const SUBSCRIPTION_STYLES: Record<string, string> = {
  basic: 'bg-slate-100 text-slate-600',
  premium: 'bg-blue-50 text-blue-600',
  enterprise: 'bg-violet-50 text-violet-600',
};

const columnHelper = createColumnHelper<Institution>();

const InstitutionsManager = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const fetchInstitutions = async () => {
      try {
        setLoading(true);
        const response: any = await apiService.getAllManagedHospitals();
        if (cancelled) return;
        if (response?.success && Array.isArray(response.data)) {
          const mapped: Institution[] = response.data.map((inst: any) => ({
            id: String(inst._id),
            name: inst.name || 'Unnamed',
            email: inst.email || '—',
            phone: inst.phone || '—',
            subscription: inst.subscription,
          }));
          setInstitutions(mapped);
        }
      } catch (err) {
        if (!cancelled) setError('Failed to load institutions');
        console.error('Failed to fetch institutions:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchInstitutions();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(
    () =>
      institutions.filter((inst) =>
        inst.name.toLowerCase().includes(searchQuery.toLowerCase()),
      ),
    [institutions, searchQuery],
  );

  const columns = useMemo(
    () => [
      columnHelper.accessor('name', {
        header: 'Institution',
        enableSorting: true,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 shrink-0 rounded-md bg-blue-50 flex items-center justify-center">
              <Building2 className="h-3.5 w-3.5 text-blue-600" />
            </div>
            <span className="font-medium text-gray-900">{row.original.name}</span>
          </div>
        ),
      }),
      columnHelper.accessor('email', {
        header: 'Email',
        enableSorting: true,
        cell: ({ row }) => <span className="text-blue-600">{row.original.email}</span>,
      }),
      columnHelper.accessor('phone', {
        header: 'Phone',
        enableSorting: true,
      }),
      columnHelper.accessor('subscription', {
        header: 'Plan',
        enableSorting: true,
        cell: ({ row }) => {
          const sub = row.original.subscription;
          if (!sub) return <span className="text-gray-400">—</span>;
          return (
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${
                SUBSCRIPTION_STYLES[sub] || 'bg-gray-100 text-gray-600'
              }`}
            >
              {sub}
            </span>
          );
        },
      }),
    ],
    [],
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-gray-500" />
          <h2 className="text-sm font-semibold text-gray-800">
            Institutions <span className="text-gray-400 font-normal">({filtered.length})</span>
          </h2>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
          <input
            type="text"
            placeholder="Search institutions..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-8 w-56 pl-8 pr-3 text-xs bg-white border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-gray-300"
          />
        </div>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white overflow-hidden">
        {loading ? (
          <div className="py-10 text-center text-xs text-gray-500">Loading institutions…</div>
        ) : error ? (
          <div className="py-10 text-center text-xs text-red-600">{error}</div>
        ) : filtered.length === 0 ? (
          <div className="py-10 flex flex-col items-center gap-1.5 text-gray-500">
            <Building2 className="h-6 w-6 text-gray-300" />
            <p className="text-xs">No institutions found</p>
          </div>
        ) : (
          <div className="px-3 py-3">
            <DataTable
              data={filtered}
              columns={columns}
              defaultPageSize={10}
              pageSizeOptions={[10, 20, 50]}
              showBorder={true}
              containerClassName="flex flex-col gap-0"
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default InstitutionsManager;
