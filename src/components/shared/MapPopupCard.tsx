import type { ReactNode } from "react";

/** Colour of the small status chip at the top of a map popup. */
export type PopupTone = "green" | "amber" | "red" | "gray" | "purple" | "blue";

const TONE: Record<PopupTone, { chip: string; dot: string }> = {
  green: { chip: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  amber: { chip: "bg-amber-50 text-amber-700", dot: "bg-amber-500" },
  red: { chip: "bg-red-50 text-red-700", dot: "bg-red-500" },
  gray: { chip: "bg-gray-100 text-gray-600", dot: "bg-gray-400" },
  purple: { chip: "bg-violet-50 text-wenav-purple", dot: "bg-wenav-purple" },
  blue: { chip: "bg-blue-50 text-blue-700", dot: "bg-blue-500" },
};

/**
 * What goes inside a map popup, so every popup on every map reads the same
 * way: an optional status chip, a title, then smaller lines underneath. The
 * box itself (corners, shadow, tip, close button) is styled in globals.css.
 */
export default function MapPopupCard({
  status,
  title,
  subtitle,
  meta,
  note,
  children,
}: {
  /** A short status, such as "Pending" or "Walking now", shown as a chip. */
  status?: { label: string; tone: PopupTone; pulse?: boolean };
  title: ReactNode;
  /** The main detail line, such as an address. */
  subtitle?: ReactNode;
  /** A quieter line, such as a date. */
  meta?: ReactNode;
  /** Free text someone wrote, such as a report's description. */
  note?: ReactNode;
  /** Buttons or a form under the details. */
  children?: ReactNode;
}) {
  return (
    <div className="min-w-[180px] max-w-[260px]">
      {status && (
        <span
          className={`mb-1.5 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONE[status.tone].chip}`}
        >
          <span className="relative flex h-1.5 w-1.5">
            {status.pulse && (
              <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${TONE[status.tone].dot} motion-reduce:animate-none`} />
            )}
            <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${TONE[status.tone].dot}`} />
          </span>
          {status.label}
        </span>
      )}
      <p className="text-sm font-semibold leading-snug text-wenav-dark">{title}</p>
      {subtitle && <p className="mt-0.5 text-xs leading-snug text-gray-600">{subtitle}</p>}
      {meta && <p className="mt-1 text-[11px] text-gray-400">{meta}</p>}
      {note && (
        <p className="mt-2 rounded-lg bg-gray-50 px-2.5 py-1.5 text-xs leading-snug text-gray-600">
          {note}
        </p>
      )}
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}
