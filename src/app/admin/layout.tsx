"use client";

import { usePathname } from "next/navigation";
import { AdminGuard } from "@/lib/auth";
import AdminMapStage from "@/components/admin/AdminMapStage";
import AdminSidebar from "@/components/admin/AdminSidebar";
import DashboardTopbar from "@/components/shared/DashboardTopbar";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const showReports = pathname === "/admin/incidents";
  const showMap = pathname === "/admin" || showReports;

  return (
    <AdminGuard>
      <div className="flex flex-col h-screen">
        <DashboardTopbar />
        <div className="flex flex-1 overflow-hidden bg-wenav-gray">
          <AdminSidebar />
          <main
            className={`relative flex-1 min-w-0 ${
              showMap ? "overflow-hidden" : "overflow-auto p-3 sm:p-6 lg:p-8"
            }`}
          >
            {showMap && <AdminMapStage showReports={showReports} />}
            {children}
          </main>
        </div>
      </div>
    </AdminGuard>
  );
}
