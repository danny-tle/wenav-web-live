import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import IncidentReports from "@/components/admin/IncidentReports";
import CaregiverIncidentsPage from "@/app/dashboard/incidents/page";
import type { Incident } from "@/lib/types";

jest.mock("next/dynamic", () => () => () => null);
jest.mock("firebase/storage", () => ({ getDownloadURL: jest.fn(), ref: jest.fn() }));
jest.mock("@/lib/firebase", () => ({ storage: {} }));
const mockUser = { uid: "u1" };
jest.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mockUser }) }));

let mockIncidents: Incident[] = [];
const mockSubscribe = (cb: (incidents: Incident[]) => void) => {
  cb(mockIncidents);
  return () => {};
};
jest.mock("@/lib/firestore", () => ({
  subscribeToIncidents: (cb: (i: Incident[]) => void) => mockSubscribe(cb),
  subscribeToUserIncidents: (_uid: string, cb: (i: Incident[]) => void) => mockSubscribe(cb),
  getIncidentAiPreReview: async () => "",
  updateIncidentStatus: jest.fn(),
  createIncident: jest.fn(),
}));

function incident(id: string, day: number, overrides: Partial<Incident>): Incident {
  return {
    id,
    type: "blocked_path",
    status: "under_review",
    location: { lat: 40.76, lng: -111.89 },
    address: `${id} St`,
    description: "",
    // The real display format, which Date can't parse.
    reportedAt: `December ${day}, 2026 at 11:00 AM MST`,
    reportedAtMs: Date.UTC(2026, 11, day, 18),
    reportedBy: "u1",
    ...overrides,
  };
}

const scrollIntoView = jest.fn();
beforeEach(() => {
  scrollIntoView.mockClear();
  Element.prototype.scrollIntoView = scrollIntoView;
  mockIncidents = [
    incident("Oak", 9, { type: "construction" }),
    incident("Elm", 10, { status: "approved" }),
    incident("Ash", 8, { status: "not_confirmed" }),
  ];
});

const order = () => screen.queryAllByText(/^(Oak|Elm|Ash) St$/).map((el) => el.textContent);
const pick = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("admin incident filters", () => {
  it("sorts by the real date, both ways", () => {
    render(<IncidentReports selected={null} onSelect={jest.fn()} />);
    expect(order()).toEqual(["Elm St", "Oak St", "Ash St"]);
    pick("Date", "oldest");
    expect(order()).toEqual(["Ash St", "Oak St", "Elm St"]);
  });

  it("filters by status, type and search", () => {
    render(<IncidentReports selected={null} onSelect={jest.fn()} />);
    pick("Status", "Rejected");
    expect(order()).toEqual(["Ash St"]);
    expect(screen.getByText("Showing 1 of 3")).toBeInTheDocument();

    pick("Type", "Under Construction");
    expect(order()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(order()).toHaveLength(3);

    pick("Type", "Under Construction");
    expect(order()).toEqual(["Oak St"]);
    pick("Type", "all");
    pick("Search incidents", "elm");
    expect(order()).toEqual(["Elm St"]);
  });

  it("clears filters that hide the report whose pin was clicked", () => {
    const { rerender } = render(<IncidentReports selected={null} onSelect={jest.fn()} />);
    pick("Status", "Rejected");
    act(() => rerender(<IncidentReports selected={{ id: "Oak", fromMap: true }} onSelect={jest.fn()} />));
    expect(order()).toHaveLength(3);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });
});

describe("opening a report", () => {
  it("reports the row that was opened, then closed, without scrolling the list", () => {
    const onSelect = jest.fn();
    const { rerender } = render(<IncidentReports selected={null} onSelect={onSelect} />);
    fireEvent.click(screen.getByText("Oak St"));
    expect(onSelect).toHaveBeenLastCalledWith("Oak");

    rerender(<IncidentReports selected={{ id: "Oak", fromMap: false }} onSelect={onSelect} />);
    fireEvent.click(screen.getByText("Oak St"));
    expect(onSelect).toHaveBeenLastCalledWith(null);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});

describe("caregiver incident sorting", () => {
  it("sorts by the real date, both ways", () => {
    render(<CaregiverIncidentsPage />);
    expect(order()).toEqual(["Elm St", "Oak St", "Ash St"]);
    fireEvent.click(screen.getByRole("button", { name: "Newest" }));
    expect(order()).toEqual(["Ash St", "Oak St", "Elm St"]);
  });
});
