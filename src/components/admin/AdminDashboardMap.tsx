"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { Map as MapGL, Marker, Popup, NavigationControl, MapRef } from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { MAP_DEFAULTS } from "@/lib/constants";
import { MAP_STYLE, TILTED_PITCH } from "@/lib/mapStyle";
import { prefersReducedMotion, useMapCamera } from "@/lib/useMapCamera";
import { MapPin, Search, X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  subscribeToIncidents,
  subscribeToUserProfiles,
  createIncident,
  updateIncidentStatus,
} from "@/lib/firestore";
import { Incident } from "@/lib/types";
import MapPopupCard from "@/components/shared/MapPopupCard";
import DropIn, { useDropDelays } from "@/components/shared/DropIn";

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

// ─── Type metadata ───────────────────────────────────────────────────────────

const TYPE_OPTIONS: { value: Incident["type"]; label: string }[] = [
  { value: "blocked_path", label: "Blocked Path" },
  { value: "construction", label: "Under Construction" },
  { value: "uneven_sidewalk", label: "Uneven Sidewalk" },
  { value: "low_obstacle", label: "Low Obstacle" },
  { value: "other", label: "Other" },
];

const TYPE_LABEL: Record<Incident["type"], string> = {
  blocked_path: "Blocked Path",
  construction: "Under Construction",
  uneven_sidewalk: "Uneven Sidewalk",
  low_obstacle: "Low Obstacle",
  other: "Other",
};

interface PendingPin {
  lat: number;
  lng: number;
}

// Red pin — approved incidents (user- or admin-created).
// Gray when it's a denied one, which only shows while it's open in the list.
function IncidentPin({ denied = false }: { denied?: boolean }) {
  return (
    <svg width={24} height={32} viewBox="0 0 24 32" fill="none">
      <path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z" fill={denied ? "#6B7280" : "#DC2626"} />
      <circle cx="12" cy="12" r="5" fill="white" />
    </svg>
  );
}

// Black pin — pending (under_review) incidents. Used for both user-submitted
// pending pins AND the admin's own just-dropped pin awaiting details.
function PendingPin() {
  return (
    <svg width={24} height={32} viewBox="0 0 24 32" fill="none">
      <path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z" fill="#0D0D0D" />
      <circle cx="12" cy="12" r="5" fill="white" />
    </svg>
  );
}

/// Reverse-geocodes a lat/lng to an address via OpenStreetMap Nominatim.
/// Falls back to a coordinate string if the API call fails. Matches the
/// behavior used by the mobile app so admin- and user-created incidents have
/// the same address format.
async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const fallback = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`,
      { headers: { "Accept-Language": "en" } }
    );
    if (!res.ok) return fallback;
    const data = await res.json();
    return (data?.display_name as string | undefined) ?? fallback;
  } catch {
    return fallback;
  }
}

/** How long the map box takes to change height; matches AdminMapStage. */
const MAP_RESIZE_MS = 500;

/** How far to zoom out when the map shrinks, so about the same area stays in view. */
const COMPACT_ZOOM_OUT = 1.5;

/** How close to go when a report is picked, matching the caregiver's page. */
const SELECTED_ZOOM = 16;

interface CameraView {
  lng: number;
  lat: number;
  zoom: number;
  pitch: number;
  bearing: number;
}

// ─── Main component ──────────────────────────────────────────────────────────

interface AdminDashboardMapProps {
  /** The short strip above the reports list: just the pins, no search or stats. */
  compact?: boolean;
  /** Called when a pin is clicked in the strip, where a popup wouldn't fit. */
  onSelectIncident?: (id: string) => void;
  /** The report open in the list below the strip: zoom in on it. */
  selected?: { id: string } | null;
}

export default function AdminDashboardMap({
  compact = false,
  onSelectIncident,
  selected = null,
}: AdminDashboardMapProps) {
  const { user } = useAuth();
  const mapRef = useRef<MapRef>(null);
  const { flyToLocation: flyTo, syncPitchToZoom } = useMapCamera(mapRef);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);

  // Which existing incident's popup is open (approve/deny), if any.
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);

  // Local state for the admin's "dropped but not yet saved" pin. Dropping the
  // pin is a separate step from opening its form — matches the two-click flow
  // this map has always had (click map to drop pin, click pin to fill it in).
  const [pendingPin, setPendingPin] = useState<PendingPin | null>(null);
  const [showPendingForm, setShowPendingForm] = useState(false);
  const [pendingType, setPendingType] = useState<Incident["type"]>("blocked_path");
  const [pendingDescription, setPendingDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Pins fall in from the sky: all of them, one after another, once the map
  // has drawn, and then each new report as it arrives. The admin's own new
  // incident skips it, since its black pin already dropped where the red one lands.
  const [mapReady, setMapReady] = useState(false);
  const skipDropAt = useRef<string | null>(null);

  // Search state
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [flyToLocation, setFlyToLocation] = useState<[number, number] | undefined>(undefined);
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Subscribe to Firestore: incidents + user count.
  useEffect(() => {
    const unsubIncidents = subscribeToIncidents(setIncidents);
    const unsubUsers = subscribeToUserProfiles((users) => setTotalUsers(users.length));
    return () => {
      unsubIncidents();
      unsubUsers();
    };
  }, []);

  // The map box is changing height. Zoom along with it so the map looks like it
  // shrinks rather than gets cropped, and go back to the same view afterwards.
  const wasCompact = useRef(compact);
  const resizing = useRef(false);
  const fullView = useRef<CameraView>({
    lng: MAP_DEFAULTS.center[1],
    lat: MAP_DEFAULTS.center[0],
    zoom: MAP_DEFAULTS.zoom,
    pitch: 0,
    bearing: 0,
  });
  useEffect(() => {
    if (wasCompact.current === compact) return;
    wasCompact.current = compact;
    setSelectedIncidentId(null);

    const map = mapRef.current?.getMap();
    if (!map) return;

    const from: CameraView = {
      ...map.getCenter(),
      zoom: map.getZoom(),
      pitch: map.getPitch(),
      bearing: map.getBearing(),
    };
    // If they switched back mid-resize, this is a halfway view: keep the old one.
    if (compact && !resizing.current) fullView.current = from;

    const to: CameraView = compact
      ? { ...fullView.current, zoom: fullView.current.zoom - COMPACT_ZOOM_OUT, pitch: 0, bearing: 0 }
      : fullView.current;

    // Move the camera by hand, one step per frame. MapLibre's own easeTo aims
    // at the old map size, so it drifts off target when the map resizes
    // underneath it; and left alone, the map only resizes every 50ms.
    const duration = prefersReducedMotion() ? 0 : MAP_RESIZE_MS;
    const startedAt = performance.now();
    resizing.current = true;
    let frame = requestAnimationFrame(function step() {
      const elapsed = performance.now() - startedAt;
      const t = duration === 0 ? 1 : Math.min(1, elapsed / duration);
      const eased = t * t * (3 - 2 * t);
      const mix = (key: keyof CameraView) => from[key] + (to[key] - from[key]) * eased;

      map.resize();
      map.jumpTo({
        center: [mix("lng"), mix("lat")],
        zoom: mix("zoom"),
        pitch: mix("pitch"),
        bearing: mix("bearing"),
      });
      map.redraw();

      // A little extra, so the last resize lands after the box has settled.
      if (elapsed < duration + 100) frame = requestAnimationFrame(step);
      else resizing.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [compact]);

  // Zoom in on the report that's open in the list, and back out when it's closed
  // or deleted.
  const focused = compact
    ? incidents.find((inc) => inc.id === selected?.id) ?? null
    : null;
  const focusedId = focused?.id ?? null;
  const focusedLat = focused?.location.lat;
  const focusedLng = focused?.location.lng;
  const zoomedIn = useRef(false);
  useEffect(() => {
    if (!compact) {
      zoomedIn.current = false;
      return;
    }
    function move() {
      if (focusedLat !== undefined && focusedLng !== undefined) {
        zoomedIn.current = true;
        flyTo(focusedLat, focusedLng, SELECTED_ZOOM);
      } else if (zoomedIn.current) {
        zoomedIn.current = false;
        const { lng, lat, zoom } = fullView.current;
        const overview = {
          center: [lng, lat] as [number, number],
          zoom: zoom - COMPACT_ZOOM_OUT,
          pitch: 0,
          bearing: 0,
        };
        const map = mapRef.current?.getMap();
        if (prefersReducedMotion()) map?.jumpTo(overview);
        else map?.flyTo({ ...overview, duration: 1500 });
      }
    }
    if (!resizing.current) {
      move();
      return;
    }
    // Clicked while the map was still shrinking: let that finish first.
    const timer = setTimeout(move, MAP_RESIZE_MS + 150);
    return () => clearTimeout(timer);
  }, [compact, selected, focusedId, focusedLat, focusedLng, flyTo]);

  // Fly the camera to a searched location, ending in the tilted 3D view.
  useEffect(() => {
    if (!flyToLocation) return;
    flyTo(flyToLocation[0], flyToLocation[1]);
  }, [flyToLocation, flyTo]);

  // Debounced geocoding search via Nominatim
  useEffect(() => {
    if (query.trim().length < 3) {
      setResults([]);
      setShowDropdown(false);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=5`,
          { headers: { "Accept-Language": "en" } }
        );
        const data: NominatimResult[] = await response.json();
        setResults(data);
        setShowDropdown(data.length > 0);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [query]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleSelect(result: NominatimResult) {
    setQuery(result.display_name);
    setFlyToLocation([parseFloat(result.lat), parseFloat(result.lon)]);
    setShowDropdown(false);
  }

  function handleClear() {
    setQuery("");
    setResults([]);
    setShowDropdown(false);
  }

  const handleMapClick = useCallback((lat: number, lng: number) => {
    // First click: drop a black pending pin. No popup, no Firestore write.
    // The admin clicks the pin itself to open the type/description form.
    setPendingPin({ lat, lng });
    setShowPendingForm(false);
    setPendingType("blocked_path");
    setPendingDescription("");
  }, []);

  const cancelPin = () => {
    setPendingPin(null);
    setShowPendingForm(false);
    setPendingDescription("");
  };

  const submitPin = async () => {
    if (!pendingPin || submitting) return;
    setSubmitting(true);
    try {
      skipDropAt.current = `${pendingPin.lat},${pendingPin.lng}`;
      const address = await reverseGeocode(pendingPin.lat, pendingPin.lng);
      await createIncident({
        type: pendingType,
        status: "approved", // admin is the reviewer, so we skip under_review
        location: { lat: pendingPin.lat, lng: pendingPin.lng },
        address,
        description: pendingDescription.trim(),
        reportedBy: user?.uid ?? "admin",
      });
      setPendingPin(null);
      setShowPendingForm(false);
      setPendingDescription("");
    } catch {
      // Swallow silently for demo; in production we'd surface an error banner.
    } finally {
      setSubmitting(false);
    }
  };

  // Denied reports stay in the list but don't belong on the map, where they
  // would look the same as approved ones.
  const mappedIncidents = incidents.filter(
    (inc) => inc.status !== "not_confirmed" || inc.id === focusedId
  );
  const selectedIncident = incidents.find((inc) => inc.id === selectedIncidentId) ?? null;

  const dropDelay = useDropDelays(
    mappedIncidents.map((inc) => inc.id),
    mapReady,
    (id) => {
      const inc = mappedIncidents.find((i) => i.id === id);
      const ownPin =
        !!inc && skipDropAt.current === `${inc.location.lat},${inc.location.lng}`;
      if (ownPin) skipDropAt.current = null;
      return ownPin;
    }
  );

  return (
    <div className="admin-map h-full w-full relative">
      <MapGL
        ref={mapRef}
        initialViewState={{
          latitude: MAP_DEFAULTS.center[0],
          longitude: MAP_DEFAULTS.center[1],
          zoom: MAP_DEFAULTS.zoom - (compact ? COMPACT_ZOOM_OUT : 0),
        }}
        mapStyle={MAP_STYLE}
        style={{ width: "100%", height: "100%" }}
        maxPitch={TILTED_PITCH}
        onClick={(e) => {
          // Adding incidents is a Dashboard thing; the strip is for looking.
          if (!compact) handleMapClick(e.lngLat.lat, e.lngLat.lng);
        }}
        onLoad={() => setMapReady(true)}
        onZoomEnd={() => {
          if (!resizing.current) syncPitchToZoom();
        }}
      >
        <NavigationControl position="top-left" showCompass visualizePitch />

        {/* Incident markers from Firestore */}
        {mapReady && mappedIncidents.map((inc) => (
          <Marker
            key={inc.id}
            longitude={inc.location.lng}
            latitude={inc.location.lat}
            anchor="bottom"
            // Reports made in one spot stack up; keep the open one on top.
            style={{ zIndex: inc.id === focusedId ? 1 : 0 }}
            onClick={(e) => {
              e.originalEvent.stopPropagation();
              if (compact) onSelectIncident?.(inc.id);
              else setSelectedIncidentId(inc.id);
            }}
          >
            <div
              className={`origin-bottom transition-transform duration-300 ${
                inc.id === focusedId ? "scale-150" : ""
              }`}
            >
              {(() => {
                const pin =
                  inc.status === "under_review" ? (
                    <PendingPin />
                  ) : (
                    <IncidentPin denied={inc.status === "not_confirmed"} />
                  );
                const delay = dropDelay(inc.id);
                return delay == null ? pin : <DropIn delayMs={delay}>{pin}</DropIn>;
              })()}
            </div>
          </Marker>
        ))}

        {!compact && selectedIncident && (
          <Popup
            longitude={selectedIncident.location.lng}
            latitude={selectedIncident.location.lat}
            anchor="bottom"
            offset={36}
            closeOnClick={false}
            onClose={() => setSelectedIncidentId(null)}
          >
            <MapPopupCard
              status={
                selectedIncident.status === "under_review"
                  ? { label: "Pending", tone: "amber" }
                  : selectedIncident.status === "approved"
                    ? { label: "Approved", tone: "green" }
                    : { label: "Denied", tone: "red" }
              }
              title={TYPE_LABEL[selectedIncident.type]}
              subtitle={selectedIncident.address}
              meta={selectedIncident.reportedAt}
              note={selectedIncident.description || undefined}
            >
              {selectedIncident.status === "under_review" && (
                <div className="flex gap-2">
                  <button
                    onClick={() => updateIncidentStatus(selectedIncident.id, "not_confirmed")}
                    className="flex-1 rounded-lg border border-gray-200 px-2 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50"
                  >
                    Deny
                  </button>
                  <button
                    onClick={() => updateIncidentStatus(selectedIncident.id, "approved")}
                    className="flex-1 rounded-lg bg-emerald-600 px-2 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                  >
                    Approve
                  </button>
                </div>
              )}
            </MapPopupCard>
          </Popup>
        )}

        {/* Admin's pending pin — local state only. Clicking it opens the
            type + description form; Submit saves as an approved incident. */}
        {!compact && pendingPin && (
          <Marker
            longitude={pendingPin.lng}
            latitude={pendingPin.lat}
            anchor="bottom"
            onClick={(e) => {
              e.originalEvent.stopPropagation();
              setShowPendingForm(true);
            }}
          >
            {/* Keyed by spot, so moving the pin drops it again. */}
            <DropIn key={`${pendingPin.lat},${pendingPin.lng}`}>
              <PendingPin />
            </DropIn>
          </Marker>
        )}

        {!compact && pendingPin && showPendingForm && (
          <Popup
            longitude={pendingPin.lng}
            latitude={pendingPin.lat}
            anchor="bottom"
            offset={36}
            closeOnClick={false}
            onClose={cancelPin}
          >
            <div className="min-w-[220px]">
              <p className="font-semibold text-sm mb-3">New Incident</p>

              <label className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Type
              </label>
              <select
                value={pendingType}
                onChange={(e) => setPendingType(e.target.value as Incident["type"])}
                className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm mb-3 outline-none focus:border-wenav-purple focus:ring-2 focus:ring-wenav-purple/15"
              >
                {TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <label className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Description <span className="font-normal normal-case text-gray-400">(optional)</span>
              </label>
              <textarea
                value={pendingDescription}
                onChange={(e) => setPendingDescription(e.target.value)}
                placeholder="Describe the hazard..."
                rows={2}
                className="w-full rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm mb-3 outline-none focus:border-wenav-purple focus:ring-2 focus:ring-wenav-purple/15 resize-none"
              />

              <div className="flex gap-2">
                <button
                  onClick={submitPin}
                  disabled={submitting}
                  className="flex-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submitting ? "Saving…" : "Submit"}
                </button>
                <button
                  onClick={cancelPin}
                  disabled={submitting}
                  className="flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          </Popup>
        )}
      </MapGL>

      {/* Search + stats. On phones it spans the map (leaving room on the left
          for the sidebar toggle) and the stats sit in one compact row; from
          lg up it is the original narrow column in the top-right corner. */}
      <div
        className={`absolute top-3 left-14 right-3 z-[1000] flex flex-col gap-2 transition-[opacity,visibility] duration-300 lg:top-4 lg:left-auto lg:right-4 lg:w-72 lg:gap-3 ${
          compact ? "invisible opacity-0" : "visible opacity-100"
        }`}
      >
        {/* Address search */}
        <div ref={dropdownRef}>
          <div className="flex items-center bg-white rounded-wenav shadow-md px-4 py-3">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => results.length > 0 && setShowDropdown(true)}
              placeholder="Enter your Address"
              className="flex-1 outline-none text-sm text-gray-600 placeholder:text-gray-400"
            />
            {loading && (
              <div className="w-4 h-4 border-2 border-gray-300 border-t-gray-600 rounded-full animate-spin flex-shrink-0 ml-2" />
            )}
            {query && !loading && (
              <button onClick={handleClear} className="ml-2 text-gray-400 hover:text-gray-600 flex-shrink-0">
                <X size={16} />
              </button>
            )}
            {!query && <MapPin size={18} className="text-wenav-dark ml-2 flex-shrink-0" />}
          </div>

          {showDropdown && (
            <div className="mt-1 bg-white rounded-wenav border border-gray-200 shadow-lg overflow-hidden">
              {results.map((result) => (
                <button
                  key={result.place_id}
                  onClick={() => handleSelect(result)}
                  className="w-full text-left px-4 py-3 text-sm text-gray-700 hover:bg-gray-50 flex items-start gap-2 border-b border-gray-100 last:border-0"
                >
                  <Search size={14} className="text-gray-400 mt-0.5 flex-shrink-0" />
                  <span className="line-clamp-2">{result.display_name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Stats cards */}
        <div className="grid grid-cols-3 gap-2 lg:grid-cols-1 lg:gap-3">
          {[
            { label: "Total Users", value: totalUsers },
            {
              label: "Pending Reports",
              value: incidents.filter((i) => i.status === "under_review").length,
            },
            {
              label: "Approved Incidents",
              value: incidents.filter((i) => i.status === "approved").length,
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="bg-white rounded-wenav shadow-md px-3 py-2 flex flex-col-reverse items-start gap-0.5 lg:px-4 lg:py-3 lg:flex-row lg:items-center lg:justify-between"
            >
              <span className="text-[11px] leading-tight text-red-400 font-medium lg:text-sm">
                {stat.label}
              </span>
              <span className="text-base font-bold text-wenav-dark lg:text-sm">
                {stat.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Instructions overlay */}
      {!compact && !pendingPin && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[1000] w-[calc(100%-2rem)] max-w-md bg-white/90 backdrop-blur-sm rounded-wenav px-4 py-2 shadow-sm">
          <p className="text-xs text-gray-500 text-center">
            Click anywhere on the map to add an incident, then click the pin to set type + description
          </p>
        </div>
      )}
    </div>
  );
}
