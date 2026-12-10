"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Search, ChevronDown, ChevronUp } from "lucide-react";
import { getDownloadURL, ref } from "firebase/storage";
import {
  getIncidentAiPreReview,
  subscribeToIncidents,
  updateIncidentStatus,
} from "@/lib/firestore";
import { storage } from "@/lib/firebase";
import { sortByReported, type SortOrder } from "@/lib/incidentOrder";
import { prefersReducedMotion } from "@/lib/useMapCamera";
import { Incident, IncidentAttachment } from "@/lib/types";

interface MockIncident {
  id: string;
  date: string;
  reportedAtMs?: number;
  location: string;
  type: string;
  status: "In-process" | "Completed" | "Rejected";
  lastUpdated: string;
  verificationNote: string;
  attachments?: IncidentAttachment[];
}

const MOCK_INCIDENTS: MockIncident[] = [
  {
    id: "mock-1",
    date: "March 1, 2026 3:45 PM (MT)",
    reportedAtMs: Date.parse("2026-03-01T15:45:00-07:00"),
    location: "1234 W Maple Dr, Salt Lake City, UT 84101, USA",
    type: "Under Construction",
    status: "In-process",
    lastUpdated: "March 20, 2026",
    verificationNote: "Insufficient information to verify the reported obstacle.",
  },
  {
    id: "mock-2",
    date: "March 1, 2026 3:45 PM (MT)",
    reportedAtMs: Date.parse("2026-03-01T15:45:00-07:00"),
    location: "1234 W Maple Dr, Salt Lake City, UT 84101, USA",
    type: "Under Construction",
    status: "In-process",
    lastUpdated: "March 20, 2026",
    verificationNote: "Area under active construction, multiple reports received.",
  },
  {
    id: "mock-3",
    date: "March 1, 2026 3:45 PM (MT)",
    reportedAtMs: Date.parse("2026-03-01T15:45:00-07:00"),
    location: "1234 W Maple Dr, Salt Lake City, UT 84101, USA",
    type: "Under Construction",
    status: "Completed",
    lastUpdated: "March 20, 2026",
    verificationNote: "Verified and confirmed by field inspection.",
  },
  {
    id: "mock-4",
    date: "February 28, 2026 10:15 AM (MT)",
    reportedAtMs: Date.parse("2026-02-28T10:15:00-07:00"),
    location: "567 E State St, Salt Lake City, UT 84102, USA",
    type: "Blocked Path",
    status: "In-process",
    lastUpdated: "March 18, 2026",
    verificationNote: "Awaiting photo evidence from reporter.",
  },
  {
    id: "mock-5",
    date: "February 25, 2026 2:30 PM (MT)",
    reportedAtMs: Date.parse("2026-02-25T14:30:00-07:00"),
    location: "890 S Main St, Salt Lake City, UT 84101, USA",
    type: "Uneven Sidewalk",
    status: "Completed",
    lastUpdated: "March 15, 2026",
    verificationNote: "Confirmed. Sidewalk repair scheduled.",
  },
];

const TYPE_LABELS: Record<Incident["type"], string> = {
  blocked_path: "Blocked Path",
  construction: "Under Construction",
  uneven_sidewalk: "Uneven Sidewalk",
  low_obstacle: "Low Obstacle",
  other: "Other",
};

// Adapts a Firestore Incident to the display shape used by mock rows
function firestoreToDisplay(inc: Incident): MockIncident {
  return {
    id: inc.id,
    date: inc.reportedAt,
    reportedAtMs: inc.reportedAtMs,
    location: inc.address,
    type: TYPE_LABELS[inc.type] ?? inc.type,
    status: inc.status === "approved" ? "Completed" : inc.status === "not_confirmed" ? "Rejected" : "In-process",
    lastUpdated: inc.lastUpdated ?? "",
    verificationNote: inc.verificationNote ?? "",
    attachments: inc.attachments ?? [],
  };
}

/** A dropdown with the arrow set in from the edge, like the caregiver page's. */
function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="relative">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="cursor-pointer appearance-none pl-4 pr-10 py-2.5 bg-white border border-gray-200 rounded-wenav text-sm text-gray-600 outline-none focus:border-wenav-purple"
      >
        {children}
      </select>
      <ChevronDown
        size={15}
        aria-hidden="true"
        className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-gray-500"
      />
    </div>
  );
}

type ResolvedMedia = IncidentAttachment & { url: string | null };

/**
 * The AI's suggestion for a report, shown above the Verification Note in the
 * same style. Renders nothing when there is no suggestion, so reports that
 * were never reviewed look exactly as before. Only mounted for the expanded
 * row.
 */
function AiPreReview({ incidentId }: { incidentId: string }) {
  const [note, setNote] = useState("");

  useEffect(() => {
    let cancelled = false;
    setNote("");
    getIncidentAiPreReview(incidentId)
      .then((text) => {
        if (!cancelled) setNote(text);
      })
      .catch((err) => console.error("Failed to load AI pre-review:", incidentId, err));
    return () => {
      cancelled = true;
    };
  }, [incidentId]);

  if (!note) return null;
  return (
    <div className="mb-4">
      <p className="text-xs text-gray-400 mb-1">AI pre-review</p>
      <p className="text-sm text-gray-700">{note}</p>
    </div>
  );
}

/**
 * Photos and videos the reporter attached. Incidents store Storage paths, not
 * URLs, so each one is resolved here — storage.rules only lets admins and the
 * reporter read them. Only mounted for the expanded row, so collapsed rows
 * cost nothing.
 */
function IncidentMedia({ attachments }: { attachments: IncidentAttachment[] }) {
  const [media, setMedia] = useState<ResolvedMedia[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      attachments.map(async (a) => {
        try {
          return { ...a, url: await getDownloadURL(ref(storage, a.path)) };
        } catch (err) {
          console.error("Failed to load incident media:", a.path, err);
          return { ...a, url: null };
        }
      }),
    ).then((resolved) => {
      if (!cancelled) setMedia(resolved);
    });
    return () => {
      cancelled = true;
    };
  }, [attachments]);

  if (attachments.length === 0) {
    return (
      <div>
        <p className="text-xs text-gray-400 mb-2">Photos &amp; video</p>
        <p className="text-sm text-gray-500">No photos or video attached.</p>
      </div>
    );
  }

  return (
    <div>
      <p className="text-xs text-gray-400 mb-2">Photos &amp; video</p>
      <div className="flex flex-wrap gap-2">
        {(media ?? attachments.map((a) => ({ ...a, url: undefined }))).map((m, i) => {
          const box = "w-40 h-28 rounded-lg bg-gray-200 overflow-hidden flex items-center justify-center";
          if (m.url === undefined) {
            return <div key={m.path} className={`${box} animate-pulse`} />;
          }
          if (m.url === null) {
            return (
              <div key={m.path} className={`${box} text-xs text-gray-500 text-center px-2`}>
                Could not load {m.kind === "video" ? "video" : "photo"}
              </div>
            );
          }
          return m.kind === "video" ? (
            <video
              key={m.path}
              src={m.url}
              controls
              preload="metadata"
              className={`${box} object-cover bg-black`}
              aria-label={`Video ${i + 1}`}
            />
          ) : (
            <a key={m.path} href={m.url} target="_blank" rel="noreferrer" className={box}>
              {/* eslint-disable-next-line @next/next/no-img-element -- short-lived Storage URL, not a static asset */}
              <img src={m.url} alt={`Photo ${i + 1}`} className="w-full h-full object-cover" />
            </a>
          );
        })}
      </div>
    </div>
  );
}

/** A new object per click, so clicking the same pin twice still scrolls to it. */
export interface SelectedReport {
  id: string;
  /** Picked by its pin rather than its row, so the list should scroll to it. */
  fromMap: boolean;
}

/**
 * The admin's list of reports. AdminMapStage shows it below the map on View
 * Incidents.
 */
export default function IncidentReports({
  selected,
  onSelect,
}: {
  /** The report whose row is open. */
  selected: SelectedReport | null;
  /** A row was opened, or closed (null). */
  onSelect: (id: string | null) => void;
}) {
  const expandedId = selected?.id ?? null;
  const [mockIncidents, setMockIncidents] = useState<MockIncident[]>(MOCK_INCIDENTS);
  // Real Firestore incidents — empty until data arrives; replaces mocks when populated
  const [liveIncidents, setLiveIncidents] = useState<Incident[]>([]);

  useEffect(() => {
    const unsub = subscribeToIncidents(setLiveIncidents);
    return unsub;
  }, []);

  // Use live Firestore data when available, otherwise fall back to mocks
  const usingLive = liveIncidents.length > 0;

  // Reports that arrive while the page is open drop into the list, the way
  // their pins drop onto the map. The first batch is already there, so it
  // doesn't; a row only drops within a moment of arriving, so changing the
  // filters later doesn't replay it.
  const seenIds = useRef<Set<string> | null>(null);
  const arrivedAt = useRef<Map<string, number>>(new Map());
  if (usingLive) {
    if (!seenIds.current) {
      seenIds.current = new Set(liveIncidents.map((inc) => inc.id));
    } else {
      for (const inc of liveIncidents) {
        if (seenIds.current.has(inc.id)) continue;
        seenIds.current.add(inc.id);
        arrivedAt.current.set(inc.id, Date.now());
      }
    }
  }
  const justArrived = (id: string) => {
    const at = arrivedAt.current.get(id);
    return at !== undefined && Date.now() - at < 1500;
  };
  const displayIncidents: MockIncident[] = useMemo(
    () => (usingLive ? liveIncidents.map(firestoreToDisplay) : mockIncidents),
    [usingLive, liveIncidents, mockIncidents]
  );

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");

  const visibleIncidents = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matching = displayIncidents.filter(
      (inc) =>
        (statusFilter === "all" || inc.status === statusFilter) &&
        (typeFilter === "all" || inc.type === typeFilter) &&
        (!query ||
          [inc.location, inc.type, inc.status, inc.date].some((text) =>
            text.toLowerCase().includes(query)
          ))
    );
    return sortByReported(matching, sortOrder);
  }, [displayIncidents, search, statusFilter, typeFilter, sortOrder]);

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setTypeFilter("all");
  };

  // A pin was clicked: open its report and scroll to it. If the filters are
  // hiding that report, clear them first; the scroll waits until it's back.
  const scrollTarget = useRef<string | null>(null);
  useEffect(() => {
    if (!selected?.fromMap) return;
    scrollTarget.current = selected.id;
    if (!document.getElementById(`report-${selected.id}`)) clearFilters();
  }, [selected]);
  useEffect(() => {
    if (!scrollTarget.current) return;
    const row = document.getElementById(`report-${scrollTarget.current}`);
    if (!row) return;
    scrollTarget.current = null;
    row.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
  }, [selected, visibleIncidents]);

  const toggleExpand = (id: string) => {
    onSelect(expandedId === id ? null : id);
  };

  const handleAction = async (id: string, action: "confirm" | "reject") => {
    if (usingLive) {
      const status = action === "confirm" ? "approved" : "not_confirmed";
      await updateIncidentStatus(id, status as Incident["status"]);
    } else {
      setMockIncidents((prev) =>
        prev.map((inc) =>
          inc.id === id ? { ...inc, status: (action === "confirm" ? "Completed" : "Rejected") as MockIncident["status"] } : inc
        )
      );
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Total incidents header */}
      <h1 className="text-2xl font-bold text-wenav-dark">
        Total Incidents {displayIncidents.length.toLocaleString()}
      </h1>

      {/* Search + filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[200px] flex items-center bg-white border border-gray-200 rounded-wenav px-4 py-2.5">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            aria-label="Search incidents"
            className="min-w-0 flex-1 outline-none text-sm text-gray-600 placeholder:text-gray-400"
          />
          <Search size={16} className="text-gray-400" />
        </div>
        <FilterSelect label="Status" value={statusFilter} onChange={setStatusFilter}>
          <option value="all">All Statuses</option>
          <option>In-process</option>
          <option>Completed</option>
          <option>Rejected</option>
        </FilterSelect>
        <FilterSelect
          label="Date"
          value={sortOrder}
          onChange={(value) => setSortOrder(value as SortOrder)}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </FilterSelect>
        <FilterSelect label="Type" value={typeFilter} onChange={setTypeFilter}>
          <option value="all">All Types</option>
          {Object.values(TYPE_LABELS).map((label) => (
            <option key={label}>{label}</option>
          ))}
        </FilterSelect>
      </div>

      {/* Table */}
      <div className="bg-white rounded-wenav border border-gray-100 overflow-x-auto">
        {/* Header and rows share one column template. The last column is a
            fixed width (not auto) so rows with Reject/Confirm buttons line up
            with rows without them. On narrow screens the table scrolls
            sideways instead of crushing the columns. */}
        <div className="min-w-[960px]">
        {/* Header */}
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_13rem] gap-4 px-6 py-3 border-b border-gray-100 text-xs font-semibold text-gray-400 uppercase tracking-wider">
          <span>Submitted Date</span>
          <span>Location</span>
          <span>Type</span>
          <span>Status</span>
          <span>Last Updated</span>
          <span className="whitespace-nowrap text-right">
            Showing {visibleIncidents.length} of {displayIncidents.length}
          </span>
        </div>

        {/* Rows */}
        {visibleIncidents.length === 0 && (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-gray-500">No incidents match your filters</p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-2 text-xs font-semibold text-wenav-purple hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}
        {visibleIncidents.map((incident) => {
          const isExpanded = expandedId === incident.id;
          return (
            <div
              key={incident.id}
              id={`report-${incident.id}`}
              className={`border-b border-gray-50 last:border-0 ${justArrived(incident.id) ? "report-drop" : ""}`}
            >
              {/* Main row */}
              <div
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_13rem] gap-4 px-6 py-4 items-center hover:bg-gray-50/50 cursor-pointer"
                onClick={() => toggleExpand(incident.id)}
              >
                <span className="text-sm text-gray-700">{incident.date}</span>
                <span className="text-sm text-gray-700">{incident.location}</span>
                <span className="text-sm text-gray-700">{incident.type}</span>
                <span
                  className={`text-sm font-medium ${
                    incident.status === "In-process"
                      ? "text-orange-500"
                      : incident.status === "Rejected"
                      ? "text-red-500"
                      : "text-emerald-500"
                  }`}
                >
                  {incident.status}
                </span>
                <span className="text-sm text-gray-500">{incident.lastUpdated}</span>
                <div className="flex items-center justify-end gap-2">
                  {incident.status === "In-process" && (
                    <>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAction(incident.id, "reject");
                        }}
                        className="px-4 py-1.5 text-xs font-semibold text-red-500 border border-red-300 rounded hover:bg-red-50 transition-colors"
                      >
                        Reject
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAction(incident.id, "confirm");
                        }}
                        className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-500 rounded hover:bg-emerald-600 transition-colors"
                      >
                        Confirm
                      </button>
                    </>
                  )}
                  {isExpanded ? (
                    <ChevronUp size={16} className="text-gray-400" />
                  ) : (
                    <ChevronDown size={16} className="text-gray-400" />
                  )}
                </div>
              </div>

              {/* Expanded details */}
              {isExpanded && (
                <div className="px-6 pb-6 pt-2 bg-gray-50/30">
                  <AiPreReview incidentId={incident.id} />
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <p className="text-xs text-gray-400 mb-1">Verification Note</p>
                      <p className="text-sm text-gray-700">
                        {incident.verificationNote}
                      </p>
                    </div>
                    <button className="text-xs text-gray-400 hover:text-wenav-purple transition-colors">
                      edit
                    </button>
                  </div>

                  <IncidentMedia attachments={incident.attachments ?? []} />
                </div>
              )}
            </div>
          );
        })}
        </div>
      </div>
    </div>
  );
}
