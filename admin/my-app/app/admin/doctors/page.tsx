"use client";

import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/shared/page-states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useCreateDoctorMutation, useDoctorsQuery } from "@/hooks/api/use-doctor-api";
import { useAuth } from "@/hooks/use-auth";
import { parseApiError } from "@/lib/api/error";
import { hasCoordinatorAccess } from "@/lib/auth/access";

const createDoctorSchema = z.object({
  email: z.string().email("Valid email is required"),
  full_name: z.string().min(2, "Name is required"),
  phone: z.string().min(6, "Phone is required"),
  speciality: z.string().min(2, "Speciality is required"),
  qualification: z.string().min(2, "Qualification is required"),
  medical_registration_number: z.string().min(2, "Registration number is required"),
  scope: z.string().min(2, "Scope is required"),
});

type CreateDoctorValues = z.infer<typeof createDoctorSchema>;

export default function DoctorsPage() {
  const { activeHospitalId, user } = useAuth();
  const doctorsQuery = useDoctorsQuery(activeHospitalId);
  const createDoctorMutation = useCreateDoctorMutation();
  const canManageDoctors = hasCoordinatorAccess(user);

  const form = useForm<CreateDoctorValues>({
    resolver: zodResolver(createDoctorSchema),
    defaultValues: {
      email: "",
      full_name: "",
      phone: "",
      speciality: "",
      qualification: "",
      medical_registration_number: "",
      scope: "",
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    if (!canManageDoctors) {
      toast.error("Only coordinator/super_coordinator can create doctors");
      return;
    }

    try {
      await createDoctorMutation.mutateAsync({
        ...values,
        active_hospital: activeHospitalId || undefined,
      });
      toast.success("Doctor created");
      form.reset();
    } catch (error) {
      toast.error(parseApiError(error));
    }
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Doctors</h1>
          <p className="text-sm text-muted-foreground">
            Doctors are filtered with the current active hospital context.
          </p>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0}>
              <Button variant="outline" disabled>
                Move doctor hospital
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>Needs backend endpoint</TooltipContent>
        </Tooltip>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Create doctor</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={onSubmit}>
              {[
                { name: "email", label: "Email", type: "email" },
                { name: "full_name", label: "Full name" },
                { name: "phone", label: "Phone" },
                { name: "speciality", label: "Speciality" },
                { name: "qualification", label: "Qualification" },
                { name: "medical_registration_number", label: "Medical registration" },
                { name: "scope", label: "Scope" },
              ].map((field) => (
                <div key={field.name} className="space-y-1">
                  <Label htmlFor={field.name}>{field.label}</Label>
                  <Input
                    id={field.name}
                    type={field.type}
                    {...form.register(field.name as keyof CreateDoctorValues)}
                  />
                </div>
              ))}

              <Button className="w-full" type="submit" disabled={createDoctorMutation.isPending}>
                {createDoctorMutation.isPending ? "Creating..." : "Create doctor"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader>
            <CardTitle>Doctor registry</CardTitle>
          </CardHeader>
          <CardContent>
            {doctorsQuery.isLoading ? (
              <TableSkeleton />
            ) : doctorsQuery.error ? (
              <ErrorState message={parseApiError(doctorsQuery.error)} />
            ) : doctorsQuery.data?.length ? (
              <DataTable
                rows={doctorsQuery.data}
                defaultSortKey="full_name"
                columns={[
                  { key: "full_name", label: "Doctor" },
                  { key: "email", label: "Email" },
                  { key: "phone", label: "Phone" },
                  { key: "speciality", label: "Speciality" },
                  { key: "qualification", label: "Qualification" },
                ]}
              />
            ) : (
              <EmptyState
                title="No doctors found"
                description="Add a doctor for the selected hospital to start assigning cases."
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
