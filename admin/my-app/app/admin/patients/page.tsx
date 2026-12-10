"use client";

import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/shared/page-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAddPatientMutation, usePatientsQuery } from "@/hooks/api/use-patient-api";
import { useAuth } from "@/hooks/use-auth";
import { parseApiError } from "@/lib/api/error";
import { hasSuperCoordinatorAccess } from "@/lib/auth/access";

const addPatientSchema = z.object({
  payloadJson: z.string().min(2, "Patient payload JSON is required"),
});

type AddPatientValues = z.infer<typeof addPatientSchema>;

export default function PatientsPage() {
  const { user } = useAuth();
  const canAccessPatients = hasSuperCoordinatorAccess(user);
  const patientsQuery = usePatientsQuery();
  const addPatientMutation = useAddPatientMutation();

  const form = useForm<AddPatientValues>({
    resolver: zodResolver(addPatientSchema),
    defaultValues: {
      payloadJson: "",
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    if (!canAccessPatients) {
      toast.error("Only super_coordinator can manage patients");
      return;
    }

    try {
      const parsed = JSON.parse(values.payloadJson) as Record<string, unknown>;
      await addPatientMutation.mutateAsync(parsed);
      toast.success("Patient created");
      form.reset();
    } catch (error) {
      toast.error(parseApiError(error));
    }
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Patients</h1>
        <p className="text-sm text-muted-foreground">Patient management is restricted to super coordinators.</p>
      </div>

      {!canAccessPatients ? (
        <Alert>
          <AlertTitle>Access limited</AlertTitle>
          <AlertDescription>
            Your role cannot create/list patients with current backend role rules.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Add patient</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={onSubmit}>
              <div className="space-y-1">
                <Label htmlFor="payloadJson">Payload JSON for POST /patient/add-new</Label>
                <Textarea
                  id="payloadJson"
                  rows={12}
                  placeholder='{"full_name":"Jane Doe"}'
                  {...form.register("payloadJson")}
                />
              </div>
              <Button className="w-full" type="submit" disabled={addPatientMutation.isPending}>
                {addPatientMutation.isPending ? "Creating..." : "Create patient"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader>
            <CardTitle>Patient list</CardTitle>
          </CardHeader>
          <CardContent>
            {patientsQuery.isLoading ? (
              <TableSkeleton />
            ) : patientsQuery.error ? (
              <ErrorState message={parseApiError(patientsQuery.error)} />
            ) : patientsQuery.data?.length ? (
              <DataTable
                rows={patientsQuery.data as Array<Record<string, unknown>>}
                columns={[
                  { key: "_id", label: "ID" },
                  { key: "full_name", label: "Name" },
                  { key: "phone", label: "Phone" },
                  { key: "gender", label: "Gender" },
                ]}
              />
            ) : (
              <EmptyState title="No patients" description="No patient records returned for your account." />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
