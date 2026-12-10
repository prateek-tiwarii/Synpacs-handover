"use client";

import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/shared/page-states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCreateExportMutation, useExportSearchQuery } from "@/hooks/api/use-export-api";
import { parseApiError } from "@/lib/api/error";

const exportSchema = z.object({
  payloadJson: z.string().min(2, "Payload JSON is required"),
});

type ExportValues = z.infer<typeof exportSchema>;

export default function ExportsPage() {
  const exportSearchQuery = useExportSearchQuery({});
  const createExportMutation = useCreateExportMutation();

  const form = useForm<ExportValues>({
    resolver: zodResolver(exportSchema),
    defaultValues: {
      payloadJson: "",
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const parsed = JSON.parse(values.payloadJson) as Record<string, unknown>;
      await createExportMutation.mutateAsync(parsed);
      toast.success("Export task created");
      form.reset();
    } catch (error) {
      toast.error(parseApiError(error));
    }
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Exports</h1>
        <p className="text-sm text-muted-foreground">Generate export jobs and inspect export search output.</p>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Create export task</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={onSubmit}>
              <div className="space-y-1">
                <Label htmlFor="payloadJson">Payload JSON for POST /export/</Label>
                <Textarea id="payloadJson" rows={12} {...form.register("payloadJson")} />
              </div>
              <Button className="w-full" type="submit" disabled={createExportMutation.isPending}>
                {createExportMutation.isPending ? "Submitting..." : "Create export"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader>
            <CardTitle>Export search results</CardTitle>
          </CardHeader>
          <CardContent>
            {exportSearchQuery.isLoading ? (
              <TableSkeleton />
            ) : exportSearchQuery.error ? (
              <ErrorState message={parseApiError(exportSearchQuery.error)} />
            ) : exportSearchQuery.data?.length ? (
              <DataTable
                rows={exportSearchQuery.data as Array<Record<string, unknown>>}
                columns={[
                  { key: "_id", label: "Export ID" },
                  { key: "type", label: "Type" },
                  { key: "status", label: "Status" },
                  { key: "createdAt", label: "Created" },
                ]}
              />
            ) : (
              <EmptyState
                title="No exports"
                description="No rows returned by POST /export/search for the default payload."
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
