"use client";

import { useMemo } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/shared/data-table";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/shared/page-states";
import { useManagedHospitalsQuery } from "@/hooks/api/use-auth-api";
import { useDoctorsQuery } from "@/hooks/api/use-doctor-api";
import { useAddHospitalMutation, useHospitalStatsQuery } from "@/hooks/api/use-hospital-api";
import { useAuth } from "@/hooks/use-auth";
import { parseApiError } from "@/lib/api/error";

const addHospitalSchema = z.object({
  name: z.string().min(2, "Name is required"),
  address: z.string().min(5, "Address is required"),
  phone: z.string().min(6, "Phone is required"),
  pac_name: z.string().optional(),
  email: z.string().email("Must be a valid email").optional().or(z.literal("")),
  subscription: z.enum(["basic", "premium", "enterprise"]).optional(),
});

type AddHospitalValues = z.infer<typeof addHospitalSchema>;

export default function HospitalsPage() {
  const { activeHospitalId } = useAuth();
  const hospitalsQuery = useManagedHospitalsQuery();
  const statsQuery = useHospitalStatsQuery(activeHospitalId);
  const doctorsQuery = useDoctorsQuery(activeHospitalId);
  const addHospitalMutation = useAddHospitalMutation();

  const form = useForm<AddHospitalValues>({
    resolver: zodResolver(addHospitalSchema),
    defaultValues: {
      name: "",
      address: "",
      phone: "",
      pac_name: "",
      email: "",
      subscription: "basic",
    },
  });

  const activeStats = useMemo(() => {
    const data = statsQuery.data ?? {};
    return Object.entries(data);
  }, [statsQuery.data]);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await addHospitalMutation.mutateAsync({
        name: values.name,
        address: values.address,
        phone: values.phone,
        pac_name: values.pac_name || undefined,
        email: values.email || undefined,
        subscription: values.subscription,
      });
      toast.success("Hospital created");
      form.reset();
    } catch (error) {
      toast.error(parseApiError(error));
    }
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Hospitals</h1>
          <p className="text-sm text-muted-foreground">
            Managed hospitals and active-hospital operational statistics.
          </p>
        </div>
        <Button variant="outline" disabled>
          Edit hospital (Backend gap)
        </Button>
      </div>

      <Alert>
        <AlertTitle>Backend gap</AlertTitle>
        <AlertDescription>
          Hospital edit and delete routes are not present in the backend contract. Actions are disabled.
        </AlertDescription>
      </Alert>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Add new hospital</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={onSubmit}>
              <div className="space-y-1">
                <Label htmlFor="name">Name</Label>
                <Input id="name" {...form.register("name")} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="address">Address</Label>
                <Input id="address" {...form.register("address")} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" {...form.register("phone")} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pac_name">PAC name (optional)</Label>
                <Input id="pac_name" {...form.register("pac_name")} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="email">Email (optional)</Label>
                <Input id="email" type="email" {...form.register("email")} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="subscription">Subscription</Label>
                <Input id="subscription" {...form.register("subscription")} placeholder="basic" />
              </div>

              {form.formState.errors.root ? (
                <p className="text-xs text-destructive">{form.formState.errors.root.message}</p>
              ) : null}

              <Button className="w-full" type="submit" disabled={addHospitalMutation.isPending}>
                {addHospitalMutation.isPending ? "Creating..." : "Create hospital"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader>
            <CardTitle>Hospital stats (active context)</CardTitle>
          </CardHeader>
          <CardContent>
            {statsQuery.isLoading ? (
              <TableSkeleton />
            ) : activeStats.length ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {activeStats.map(([key, value]) => (
                  <div key={key} className="rounded-lg border p-3">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">{key}</p>
                    <p className="mt-1 text-xl font-semibold">{String(value)}</p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState title="No stats yet" description="No statistics returned for the current hospital." />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Managed hospitals</CardTitle>
        </CardHeader>
        <CardContent>
          {hospitalsQuery.isLoading ? (
            <TableSkeleton />
          ) : hospitalsQuery.error ? (
            <ErrorState message={parseApiError(hospitalsQuery.error)} />
          ) : hospitalsQuery.data?.length ? (
            <DataTable
              rows={hospitalsQuery.data}
              defaultSortKey="name"
              columns={[
                { key: "name", label: "Name" },
                { key: "address", label: "Address" },
                { key: "phone", label: "Phone" },
                { key: "pac_name", label: "PAC" },
                { key: "subscription", label: "Subscription" },
              ]}
            />
          ) : (
            <EmptyState
              title="No managed hospitals"
              description="Try attaching hospitals to your user or creating one with the form."
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Doctors tab (selected hospital)</CardTitle>
        </CardHeader>
        <CardContent>
          {doctorsQuery.isLoading ? (
            <TableSkeleton />
          ) : doctorsQuery.data?.length ? (
            <DataTable
              rows={doctorsQuery.data}
              defaultSortKey="full_name"
              columns={[
                { key: "full_name", label: "Doctor" },
                { key: "email", label: "Email" },
                { key: "phone", label: "Phone" },
                { key: "speciality", label: "Speciality" },
              ]}
            />
          ) : (
            <EmptyState
              title="No doctors in this hospital"
              description="Select another hospital context or add doctors from the Doctors module."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
