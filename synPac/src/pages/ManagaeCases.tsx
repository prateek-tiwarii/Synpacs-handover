import ShowAllPatients from "@/components/patient/ShowAllPatients";
import RecentPatientTable from "@/components/dashboard/RecentPatientTable";
import { useUser } from "@/hooks/useUser";

const ManageCases = () => {
  const { role } = useUser();
  const isCoordinator = role === "coordinator" || role === "super_coordinator";

  return (
    <div className="space-y-2 p-2">
      {isCoordinator ? (
        <RecentPatientTable
          defaultPeriodDays={30}
          title="Manage Cases"
          description="Browse and manage all cases"
          showViewAllLink={false}
        />
      ) : (
        <ShowAllPatients />
      )}
    </div>
  );
};

export default ManageCases;