"use client";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/shared/page-states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCasesQuery } from "@/hooks/api/use-cases-api";
import { parseApiError } from "@/lib/api/error";

export default function CasesPage() {
  const casesQuery = useCasesQuery();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Cases</h1>
        <p className="text-sm text-muted-foreground">Case queue and assignments from cases endpoints.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All cases</CardTitle>
        </CardHeader>
        <CardContent>
          {casesQuery.isLoading ? (
            <TableSkeleton />
          ) : casesQuery.error ? (
            <ErrorState message={parseApiError(casesQuery.error)} />
          ) : casesQuery.data?.length ? (
            <DataTable
              rows={casesQuery.data as Array<Record<string, unknown>>}
              columns={[
                { key: "_id", label: "Case ID" },
                { key: "patient_name", label: "Patient" },
                { key: "status", label: "Status" },
                { key: "priority", label: "Priority" },
                { key: "updatedAt", label: "Updated" },
              ]}
            />
          ) : (
            <EmptyState title="No cases" description="No cases returned by /cases/get-all-cases." />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
