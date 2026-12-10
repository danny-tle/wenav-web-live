"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import IncidentReports, { type SelectedReport } from "@/components/admin/IncidentReports";

const AdminDashboardMap = dynamic(
  () => import("@/components/admin/AdminDashboardMap"),
  {
    ssr: false,
    loading: () => <div className="w-full h-full bg-white animate-pulse" />,
  }
);

/**
 * The admin Dashboard and View Incidents screens, which share one map.
 *
 * It sits in the admin layout rather than in either page, so the map stays
 * alive when the admin moves between the two: it shrinks to a strip along the
 * top while the reports slide up from below, and back again.
 */
export default function AdminMapStage({ showReports }: { showReports: boolean }) {
  // The report that's open in the list and zoomed in on the map.
  const [selected, setSelected] = useState<SelectedReport | null>(null);

  // Start fresh next time, rather than zoomed in on an old report.
  useEffect(() => {
    if (!showReports) setSelected(null);
  }, [showReports]);

  return (
    <div className="absolute inset-3 sm:inset-6 lg:inset-8">
      {/* Keep the duration in step with MAP_RESIZE_MS in AdminDashboardMap. */}
      <div
        className={`absolute inset-x-0 top-0 isolate overflow-hidden rounded-wenav transition-[height] duration-500 ease-in-out motion-reduce:transition-none ${
          showReports ? "h-[max(10rem,34%)]" : "h-full"
        }`}
      >
        <AdminDashboardMap
          compact={showReports}
          selected={selected}
          onSelectIncident={(id) => setSelected({ id, fromMap: true })}
        />
      </div>

      {/* `invisible` keeps the tucked-away list out of the tab order. */}
      <section
        aria-label="Incident reports"
        className={`absolute inset-x-0 bottom-0 top-[calc(max(10rem,34%)+1.5rem)] overflow-y-auto transition-[transform,visibility] duration-500 ease-in-out motion-reduce:transition-none ${
          showReports ? "visible translate-y-0" : "invisible translate-y-[calc(100%+2rem)]"
        }`}
      >
        <IncidentReports
          selected={selected}
          onSelect={(id) => setSelected(id ? { id, fromMap: false } : null)}
        />
      </section>
    </div>
  );
}
