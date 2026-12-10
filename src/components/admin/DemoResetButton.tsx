"use client";

import { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RotateCcw } from "lucide-react";
import { deleteDemoData, findDemoData, type DemoData } from "@/lib/demoReset";

type ResetState =
  | { step: "closed" | "checking" }
  | { step: "confirm" | "deleting"; data: DemoData }
  | { step: "done"; summary: string }
  | { step: "error"; message: string };

/** "3 reports and 1 caregiver connection", leaving out whichever is zero. */
function describe({ reports, links }: DemoData): string {
  const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  return [
    reports.length > 0 && count(reports.length, "report"),
    links.length > 0 && count(links.length, "caregiver connection"),
  ]
    .filter(Boolean)
    .join(" and ");
}

/**
 * Demo day only (live/demo-day branch): clears the past 24 hours of reports and
 * caregiver connections, so each round of visitors starts clean. Deleting is
 * permanent, so it always says what will go and asks first.
 */
export default function DemoResetButton() {
  const [state, setState] = useState<ResetState>({ step: "closed" });
  const titleId = useId();
  // Bumped on close, so a check that was cancelled can't reopen the dialog.
  const checkId = useRef(0);
  const close = () => {
    checkId.current += 1;
    setState({ step: "closed" });
  };

  async function check() {
    const id = ++checkId.current;
    setState({ step: "checking" });
    try {
      const data = await findDemoData();
      if (id === checkId.current) setState({ step: "confirm", data });
    } catch (err) {
      if (id !== checkId.current) return;
      console.error("Demo reset: couldn't load reports:", err);
      setState({ step: "error", message: "Couldn't load the demo data. Nothing was deleted." });
    }
  }

  async function reset(data: DemoData) {
    setState({ step: "deleting", data });
    try {
      await deleteDemoData(data);
      setState({ step: "done", summary: describe(data) });
    } catch (err) {
      console.error("Demo reset failed:", err);
      setState({ step: "error", message: "The reset didn't finish. Please try again." });
    }
  }

  const data = state.step === "confirm" || state.step === "deleting" ? state.data : null;
  const canDelete = data !== null && data.reports.length + data.links.length > 0;

  let title = "Checking…";
  let body = "Looking for reports and caregiver connections from the past 24 hours.";
  if (data && !canDelete) {
    title = "Nothing to clear";
    body = "There are no reports or caregiver connections from the past 24 hours.";
  } else if (data) {
    title = `Delete ${describe(data)}?`;
    body =
      "This permanently deletes everything below from the past 24 hours, including report photos and videos. Accounts are kept. This can't be undone.";
  } else if (state.step === "done") {
    title = "Demo reset";
    body = `Deleted ${state.summary}. The lists and maps update on their own in a few seconds.`;
  } else if (state.step === "error") {
    title = "Something went wrong";
    body = state.message;
  }

  const oldestReport =
    data && data.reports.length > 0
      ? new Date(
          Math.min(...data.reports.map((d) => d.data().reportedAt.toMillis()))
        ).toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : null;

  return (
    <>
      <button
        type="button"
        onClick={check}
        className="flex items-center gap-2 rounded-wenav bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700"
      >
        <RotateCcw size={16} aria-hidden="true" />
        RESET: DEMO
      </button>

      {/* In a portal, so it covers the sidebar and top bar too. */}
      {state.step !== "closed" &&
        createPortal(
          <div className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/40 px-4">
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby={titleId}
              onKeyDown={(e) => {
                if (e.key === "Escape" && state.step !== "deleting") close();
              }}
              className="w-full max-w-sm rounded-wenav bg-white p-6 shadow-xl"
            >
              <h2 id={titleId} className="text-lg font-bold text-wenav-dark">
                {title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">{body}</p>
              {data && canDelete && (
                <ul className="mt-3 max-h-40 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-gray-600">
                  {oldestReport && (
                    <li>Reports: pending, approved and rejected, going back to {oldestReport}</li>
                  )}
                  {/* By name, so the team can spot a connection they need. */}
                  {data.links.map((link) => (
                    <li key={link.id}>
                      Connection: {link.data().userName} with caregiver {link.data().caregiverName}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  autoFocus
                  onClick={close}
                  disabled={state.step === "deleting"}
                  className="rounded-wenav border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-50"
                >
                  {canDelete || state.step === "checking" ? "Cancel" : "Close"}
                </button>
                {data && canDelete && (
                  <button
                    type="button"
                    onClick={() => reset(data)}
                    disabled={state.step === "deleting"}
                    className="rounded-wenav bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50"
                  >
                    {state.step === "deleting" ? "Deleting…" : "Delete"}
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
