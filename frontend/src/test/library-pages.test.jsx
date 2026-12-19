import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Issue from "@/routes/app.issue";
import Returns from "@/routes/app.returns";
import { fmtDate, today } from "@/lib/ui-helpers";

const mocks = vi.hoisted(() => ({
  activeLoans: vi.fn(),
  returnLoan: vi.fn(),
  renew: vi.fn(),
  settings: vi.fn(),
  members: vi.fn(),
  books: vi.fn(),
  issue: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/integrations/library-api", () => ({
  libraryApi: mocks,
  apiResult: async (request) => {
    try {
      return { data: await request, error: null };
    } catch (error) {
      return { data: null, error };
    }
  },
}));
vi.mock("@/integrations/library-socket", () => ({ subscribeLibrary: () => () => {} }));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));

beforeEach(() => vi.resetAllMocks());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("return and renewal screen", () => {
  it.each([
    [10, "Returned. Fine charged: ₹10"],
    [0, "Returned. No fine."],
  ])("shows the amount returned by the API when the fine is %i", async (fine, message) => {
    mocks.activeLoans.mockResolvedValue([
      {
        id: 12,
        book_title: "Sample book",
        member_name: "Sample member",
        issue_date: "2026-01-01",
        due_date: "2026-01-16",
        renew_count: 0,
        is_overdue: true,
        late_days: 5,
        fine_amount: 10,
      },
    ]);
    mocks.returnLoan.mockResolvedValue({ fine });
    render(<Returns />);
    expect(await screen.findByText("Sample book")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Return" }));
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith(message));
    expect(mocks.returnLoan).toHaveBeenCalledWith(12);
    await waitFor(() => expect(mocks.activeLoans).toHaveBeenCalledTimes(2));
  });
});

describe("issue screen", () => {
  it.each([
    ["student", "16 Jan 2026"],
    ["teacher", "31 Jan 2026"],
  ])("shows the %s borrowing period and handles an empty date", async (role, expected) => {
    mocks.settings.mockResolvedValue({ student_borrow_days: 15, teacher_borrow_days: 30 });
    mocks.members.mockResolvedValue([{ id: "member-1", name: "Sample member", role }]);
    mocks.books.mockResolvedValue({
      results: [{ id: 4, title: "Sample book", available_copies: 2 }],
    });
    mocks.issue.mockResolvedValue({});
    vi.stubGlobal("crypto", { randomUUID: () => "00000000-0000-4000-8000-000000000001" });
    const { container } = render(<Issue />);
    fireEvent.change(screen.getByPlaceholderText("Search name or roll number"), {
      target: { value: "Sample" },
    });
    fireEvent.change(screen.getByPlaceholderText("Search title or author"), {
      target: { value: "Sample" },
    });
    fireEvent.click(await screen.findByRole("button", { name: /Sample member/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Sample book/ }));
    const date = container.querySelector('input[type="date"]');
    fireEvent.change(date, { target: { value: "" } });
    expect(screen.getByText(/Due date:/)).toHaveTextContent("—");
    fireEvent.change(date, { target: { value: "2026-01-01" } });
    expect(screen.getByText(expected)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Issue book" }));
    await waitFor(() =>
      expect(mocks.issue).toHaveBeenCalledWith(
        4,
        "member-1",
        "2026-01-01",
        "00000000-0000-4000-8000-000000000001",
      ),
    );
  });
});

describe("library date display", () => {
  it.each([
    ["2026-12-31T18:29:59Z", "2026-12-31"],
    ["2026-12-31T18:30:00Z", "2027-01-01"],
  ])("uses the Kolkata calendar at %s", (instant, expected) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(instant));
    expect(today()).toBe(expected);
    expect(fmtDate("2026-01-01")).toBe("01 Jan 2026");
  });
});
