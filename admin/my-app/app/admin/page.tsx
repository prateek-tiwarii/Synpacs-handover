"use client";

import { Building2, Stethoscope, UserRound, Users } from "lucide-react";

import { useDoctorsQuery } from "@/hooks/api/use-doctor-api";
import { useManagedHospitalsQuery } from "@/hooks/api/use-auth-api";
import { usePatientsQuery } from "@/hooks/api/use-patient-api";
import { useUsersQuery } from "@/hooks/api/use-user-api";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TableSkeleton } from "@/components/shared/page-states";

export default function DashboardPage() {
  const { activeHospitalId } = useAuth();
  const hospitalsQuery = useManagedHospitalsQuery();
  const doctorsQuery = useDoctorsQuery(activeHospitalId);
  const usersQuery = useUsersQuery(activeHospitalId);
  const patientsQuery = usePatientsQuery();

  if (
    hospitalsQuery.isLoading ||
    doctorsQuery.isLoading ||
    usersQuery.isLoading ||
    patientsQuery.isLoading
  ) {
    return <TableSkeleton />;
  }

  const cards = [
    {
      label: "Managed hospitals",
      value: hospitalsQuery.data?.length ?? 0,
      icon: Building2,
    },
    {
      label: "Doctors in context",
      value: doctorsQuery.data?.length ?? 0,
      icon: Stethoscope,
    },
    {
      label: "Users in context",
      value: usersQuery.data?.length ?? 0,
      icon: Users,
    },
    {
      label: "Patients",
      value: patientsQuery.data?.length ?? 0,
      icon: UserRound,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Operational summary using the current active hospital context.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label} className="border-border/70">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">{card.label}</CardTitle>
              </CardHeader>
              <CardContent className="flex items-end justify-between">
                <p className="text-3xl font-semibold">{card.value}</p>
                <Icon className="size-6 text-primary" />
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
