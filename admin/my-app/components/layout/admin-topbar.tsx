"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";

export function AdminTopbar() {
  const router = useRouter();
  const { user, hospitals, activeHospitalId, setActiveHospitalId, logout } = useAuth();

  const activeHospitalName = useMemo(
    () => hospitals.find((hospital) => hospital._id === activeHospitalId)?.name ?? "No hospital",
    [activeHospitalId, hospitals]
  );

  return (
    <header className="sticky top-0 z-20 border-b bg-background/95 px-4 py-3 backdrop-blur lg:px-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Operational Admin Console</h2>
          <p className="text-xs text-muted-foreground">Current hospital: {activeHospitalName}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={activeHospitalId || "none"} onValueChange={(value) => setActiveHospitalId(value)}>
            <SelectTrigger className="min-w-56">
              <SelectValue placeholder="Select hospital context" />
            </SelectTrigger>
            <SelectContent>
              {hospitals.length ? (
                hospitals.map((hospital) => (
                  <SelectItem key={hospital._id} value={hospital._id}>
                    {hospital.name}
                  </SelectItem>
                ))
              ) : (
                <SelectItem value="none" disabled>
                  No hospitals available
                </SelectItem>
              )}
            </SelectContent>
          </Select>

          <div className="rounded-lg border bg-card px-3 py-2 text-xs">
            <p className="font-medium">{user?.full_name ?? "Unknown user"}</p>
            <p className="text-muted-foreground">{user?.role ?? "No role"}</p>
          </div>

          <Button
            variant="outline"
            onClick={() => {
              logout();
              router.replace("/login");
            }}
          >
            <LogOut className="size-4" />
            Logout
          </Button>
        </div>
      </div>
    </header>
  );
}
