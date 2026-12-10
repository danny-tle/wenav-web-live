import type { Incident } from "@/lib/types";

export type SortOrder = "newest" | "oldest";

/**
 * Sorts reports by when they were made. Uses `reportedAtMs` because the
 * display string ("December 9, 2026 at 5:22 PM MST") can't be parsed back into
 * a date. A report with no time yet was only just submitted and is waiting for
 * the server's timestamp, so it counts as the newest.
 */
export function sortByReported<T extends Pick<Incident, "reportedAtMs">>(
  items: T[],
  order: SortOrder
): T[] {
  const time = (item: T) => item.reportedAtMs ?? Number.MAX_SAFE_INTEGER;
  return [...items].sort((a, b) =>
    order === "newest" ? time(b) - time(a) : time(a) - time(b)
  );
}
