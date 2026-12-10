import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import DemoResetButton from "@/components/admin/DemoResetButton";

const mockGetDocs = jest.fn();
const mockWhere = jest.fn();
const mockBatchDelete = jest.fn();
const mockCommit = jest.fn();
const mockDeleteObject = jest.fn();
jest.mock("@/lib/firebase", () => ({ db: {}, storage: {} }));
jest.mock("firebase/firestore", () => ({
  collection: (_db: unknown, name: string) => name,
  query: (name: string) => name,
  where: (...args: unknown[]) => mockWhere(...args),
  getDocs: (name: string) => mockGetDocs(name),
  writeBatch: () => ({ delete: mockBatchDelete, commit: mockCommit }),
  Timestamp: { fromMillis: (ms: number) => ms },
}));
jest.mock("firebase/storage", () => ({
  ref: (_storage: unknown, path: string) => path,
  deleteObject: (path: string) => mockDeleteObject(path),
}));

const report = (id: string, attachments?: { path: string }[]) => ({
  ref: id,
  data: () => ({ reportedAt: { toMillis: () => Date.now() - 1000 }, attachments }),
});

const link = (id: string) => ({
  id,
  ref: id,
  data: () => ({ userName: "Alex", caregiverName: "Sam" }),
});
const mockData = (data: Record<string, unknown[]>) =>
  mockGetDocs.mockImplementation(async (name: string) => ({ docs: data[name] ?? [] }));

beforeEach(() => {
  jest.clearAllMocks();
  mockCommit.mockResolvedValue(undefined);
  mockDeleteObject.mockResolvedValue(undefined);
  mockData({
    incidents: [report("a", [{ path: "media/a.jpg" }]), report("b")],
    links: [link("alex_sam")],
  });
});

const click = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

it("asks first, and deletes nothing on Cancel", async () => {
  render(<DemoResetButton />);
  await click("RESET: DEMO");
  expect(screen.getByText("Delete 2 reports and 1 caregiver connection?")).toBeInTheDocument();
  expect(screen.getByText(/Alex with caregiver Sam/)).toBeInTheDocument();

  await click("Cancel");
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(mockCommit).not.toHaveBeenCalled();
});

it("deletes the past 24 hours of reports, their media, and connections", async () => {
  render(<DemoResetButton />);
  await click("RESET: DEMO");
  expect(mockWhere.mock.calls.map(([field, op]) => [field, op])).toEqual([
    ["reportedAt", ">="],
    ["createdAt", ">="],
  ]);
  mockWhere.mock.calls.forEach(([, , since]) =>
    expect(Math.abs(Date.now() - 24 * 3600 * 1000 - since)).toBeLessThan(5000)
  );

  await click("Delete");
  expect(mockBatchDelete.mock.calls.map(([ref]) => ref)).toEqual(["a", "b", "alex_sam"]);
  expect(mockDeleteObject).toHaveBeenCalledWith("media/a.jpg");
  expect(screen.getByText(/Deleted 2 reports and 1 caregiver connection/)).toBeInTheDocument();
});

it("says so when the delete fails", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  mockCommit.mockRejectedValue(new Error("offline"));
  render(<DemoResetButton />);
  await click("RESET: DEMO");
  await click("Delete");
  expect(screen.getByText("Something went wrong")).toBeInTheDocument();
});

it("offers no Delete button when there is nothing to clear", async () => {
  mockData({});
  render(<DemoResetButton />);
  await click("RESET: DEMO");
  expect(screen.getByText("Nothing to clear")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
});
