import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useMap } from "react-map-gl/maplibre";

/** Gap between pins dropping in on first load, and the most the last one waits. */
const DROP_STAGGER_MS = 70;
const DROP_STAGGER_MAX_MS = 1000;

/** Wraps a pin so it falls in from the sky when it mounts (see .pin-drop in globals.css). */
export default function DropIn({ delayMs = 0, children }: { delayMs?: number; children: ReactNode }) {
  return (
    <div className="pin-drop" style={{ "--drop-delay": `${delayMs}ms` } as CSSProperties}>
      <span className="pin-drop-shadow" />
      <div className="pin-drop-body">{children}</div>
    </div>
  );
}

/**
 * How long each pin waits before it drops, or null for one that shouldn't drop.
 *
 * Nothing is handed out until `ready` (the map has drawn), so pins don't land
 * on a blank map. The pins there at that point fall one after another; any
 * that show up later fall straight away. A pin keeps its delay, so re-renders
 * don't restart or cut short its fall.
 */
export function useDropDelays(
  ids: string[],
  ready: boolean,
  skip?: (id: string) => boolean
): (id: string) => number | null {
  const delays = useRef(new Map<string, number | null>());
  const firstBatch = useRef(true);
  if (ready) {
    let index = 0;
    for (const id of ids) {
      if (delays.current.has(id)) continue;
      delays.current.set(
        id,
        skip?.(id)
          ? null
          : firstBatch.current
            ? Math.min(index++ * DROP_STAGGER_MS, DROP_STAGGER_MAX_MS)
            : 0
      );
    }
    if (ids.length > 0) firstBatch.current = false;
  }
  return (id) => delays.current.get(id) ?? null;
}

/**
 * Whether the map this is rendered inside has finished its first load, so
 * its tiles are on screen. Only works inside a react-map-gl <Map>.
 */
export function useMapReady(): boolean {
  const { current } = useMap();
  const map = current?.getMap?.() ?? current;
  const [ready, setReady] = useState(
    () => !map || typeof map.loaded !== "function" || map.loaded()
  );
  useEffect(() => {
    if (ready || !map) return;
    const done = () => setReady(true);
    // "load" if it hasn't happened yet; "idle" if it has and tiles are still coming in.
    map.once("load", done);
    map.once("idle", done);
    return () => {
      map.off("load", done);
      map.off("idle", done);
    };
  }, [map, ready]);
  return ready;
}
