"use client";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/shared/page-states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useReportsQuery } from "@/hooks/api/use-reports-api";
import { parseApiError } from "@/lib/api/error";

export default function ReportsPage() {
  const reportsQuery = useReportsQuery();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Reports</h1>
        <p className="text-sm text-muted-foreground">Versioned reports list from POST /reports/list.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Report list</CardTitle>
        </CardHeader>
        <CardContent>
          {reportsQuery.isLoading ? (
            <TableSkeleton />
          ) : reportsQuery.error ? (
            <ErrorState message={parseApiError(reportsQuery.error)} />
          ) : reportsQuery.data?.length ? (
            <DataTable
              rows={reportsQuery.data as Array<Record<string, unknown>>}
              columns={[
                { key: "_id", label: "Report ID" },
                { key: "status", label: "Status" },
                { key: "case_id", label: "Case ID" },
                { key: "reviewed_by", label: "Reviewed by" },
                { key: "updatedAt", label: "Updated" },
              ]}
            />
          ) : (
            <EmptyState title="No reports" description="No reports returned by /reports/list." />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
