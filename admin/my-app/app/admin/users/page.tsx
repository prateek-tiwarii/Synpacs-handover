"use client";

import { z } from "zod";
import { useForm } from "react-hook-form";
import { useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import { DataTable } from "@/components/shared/data-table";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/shared/page-states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCreateUserMutation, useDeleteUserMutation, useUsersQuery } from "@/hooks/api/use-user-api";
import { useAuth } from "@/hooks/use-auth";
import { parseApiError } from "@/lib/api/error";
import { hasCoordinatorAccess } from "@/lib/auth/access";
import type { UserRole } from "@/lib/types/api";

const createUserSchema = z
  .object({
    email: z.string().email("Valid email is required"),
    full_name: z.string().min(2, "Name is required"),
    phone: z.string().min(6, "Phone is required"),
    role: z.enum([
      "super_coordinator",
      "coordinator",
      "doctor",
      "frontdesk",
      "billing",
      "accounts",
    ]),
    speciality: z.string().optional(),
    available_days: z.string().optional(),
    available_times: z.string().optional(),
    qualification: z.string().optional(),
    medical_registration_number: z.string().optional(),
    scope: z.string().optional(),
  })
  .superRefine((values, ctx) => {
    if (values.role === "doctor") {
      const doctorFields: Array<keyof typeof values> = [
        "speciality",
        "available_days",
        "available_times",
        "qualification",
        "medical_registration_number",
        "scope",
      ];
      doctorFields.forEach((field) => {
        if (!values[field]) {
          ctx.addIssue({
            path: [field],
            code: z.ZodIssueCode.custom,
            message: `${field} is required for doctor role`,
          });
        }
      });
    }
  });

type CreateUserValues = z.infer<typeof createUserSchema>;

export default function UsersPage() {
  const { user, activeHospitalId } = useAuth();
  const usersQuery = useUsersQuery(activeHospitalId);
  const createUserMutation = useCreateUserMutation();
  const deleteUserMutation = useDeleteUserMutation();
  const canManageUsers = hasCoordinatorAccess(user);

  const form = useForm<CreateUserValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      email: "",
      full_name: "",
      phone: "",
      role: "frontdesk",
      speciality: "",
      available_days: "",
      available_times: "",
      qualification: "",
      medical_registration_number: "",
      scope: "",
    },
  });

  const selectedRole = useWatch({ control: form.control, name: "role" });

  const onSubmit = form.handleSubmit(async (values) => {
    if (!canManageUsers) {
      toast.error("Only coordinator/super_coordinator can manage users");
      return;
    }

    try {
      await createUserMutation.mutateAsync({
        email: values.email,
        full_name: values.full_name,
        phone: values.phone,
        role: values.role as UserRole,
        speciality: values.speciality || undefined,
        available_days: values.available_days
          ? values.available_days.split(",").map((value) => value.trim())
          : undefined,
        available_times: values.available_times
          ? values.available_times.split(",").map((value) => value.trim())
          : undefined,
        qualification: values.qualification || undefined,
        medical_registration_number: values.medical_registration_number || undefined,
        scope: values.scope || undefined,
      });
      toast.success("User created");
      form.reset();
    } catch (error) {
      toast.error(parseApiError(error));
    }
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Users</h1>
        <p className="text-sm text-muted-foreground">Create and manage users in the selected hospital.</p>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Create user</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={onSubmit}>
              <div className="space-y-1">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" {...form.register("email")} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="full_name">Full name</Label>
                <Input id="full_name" {...form.register("full_name")} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" {...form.register("phone")} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="role">Role</Label>
                <Input id="role" {...form.register("role")} placeholder="frontdesk" />
              </div>

              {selectedRole === "doctor" ? (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="speciality">Speciality</Label>
                    <Input id="speciality" {...form.register("speciality")} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="available_days">Available days (comma separated)</Label>
                    <Input id="available_days" {...form.register("available_days")} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="available_times">Available times (comma separated)</Label>
                    <Input id="available_times" {...form.register("available_times")} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="qualification">Qualification</Label>
                    <Input id="qualification" {...form.register("qualification")} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="medical_registration_number">Medical registration</Label>
                    <Input
                      id="medical_registration_number"
                      {...form.register("medical_registration_number")}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="scope">Scope</Label>
                    <Input id="scope" {...form.register("scope")} />
                  </div>
                </>
              ) : null}

              <Button className="w-full" type="submit" disabled={createUserMutation.isPending}>
                {createUserMutation.isPending ? "Creating..." : "Create user"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader>
            <CardTitle>User registry</CardTitle>
          </CardHeader>
          <CardContent>
            {usersQuery.isLoading ? (
              <TableSkeleton />
            ) : usersQuery.error ? (
              <ErrorState message={parseApiError(usersQuery.error)} />
            ) : usersQuery.data?.length ? (
              <DataTable
                rows={usersQuery.data.map((entry) => ({ ...entry, actions: entry._id }))}
                defaultSortKey="full_name"
                columns={[
                  { key: "full_name", label: "Name" },
                  { key: "email", label: "Email" },
                  { key: "phone", label: "Phone" },
                  { key: "role", label: "Role" },
                  {
                    key: "actions",
                    label: "Actions",
                    render: (row) => (
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={deleteUserMutation.isPending || !canManageUsers}
                        onClick={async () => {
                          try {
                            await deleteUserMutation.mutateAsync(String(row._id));
                            toast.success("User deleted");
                          } catch (error) {
                            toast.error(parseApiError(error));
                          }
                        }}
                      >
                        Delete
                      </Button>
                    ),
                  },
                ]}
              />
            ) : (
              <EmptyState title="No users found" description="Add users to begin role-based operations." />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
