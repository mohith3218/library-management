import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, matchRoutes, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "@/router";
const auth = vi.hoisted(() => ({
  me: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  recover: vi.fn(),
  approvals: vi.fn(),
  reset: vi.fn(),
  academics: vi.fn(),
  register: vi.fn(),
  options: vi.fn(),
}));
const noSession = new Error("No session");
vi.mock("@/integrations/library-socket", () => ({
  subscribeLibrary: () => () => {},
  startLibrarySocket: () => () => {},
}));
const library = vi.hoisted(() => ({
  profile: vi.fn(),
  unread: vi.fn(),
  myLoans: vi.fn(),
  myFines: vi.fn(),
  announcements: vi.fn(),
  settings: vi.fn(),
  dashboard: vi.fn(),
  approvals: vi.fn(),
}));
vi.mock("@/integrations/library-api", () => ({
  libraryApi: library,
  apiMessage: (e) => e.message,
  apiResult: async (request) => ({ data: await request, error: null }),
}));
vi.mock("@/integrations/jwt-auth", () => ({
  jwtAuth: auth,
  unauthorized: (error) => error === noSession,
}));
const student = { id: "student-id", name: "Synthetic Student", role: "student", status: "active" };
const show = (path) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
};
beforeEach(() => {
  vi.resetAllMocks();
  auth.options.mockResolvedValue({ emailVerificationRequired: true, emailRecoveryAvailable: true });
  library.profile.mockResolvedValue(student);
  library.unread.mockResolvedValue({ count: 0 });
  for (const loader of [library.myLoans, library.myFines, library.announcements, library.approvals])
    loader.mockResolvedValue([]);
  library.settings.mockResolvedValue({ warning_days_before_due: 2 });
  library.dashboard.mockResolvedValue({ stats: {}, recent: [], overdue: [] });
  window.history.replaceState(null, "", "/");
});
describe("MERN application routes", () => {
  it("redirects an unauthenticated library deep link to the existing login screen", async () => {
    auth.me.mockRejectedValue(noSession);
    const router = show("/app/books");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/login");
  });
  it("signs in and out through the JWT client", async () => {
    auth.me.mockResolvedValue(student);
    auth.login.mockResolvedValue(undefined);
    auth.logout.mockResolvedValue(undefined);
    show("/login");
    expect(
      await screen.findByText(/New accounts must complete the emailed setup link/),
    ).toBeVisible();
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "student@example.test" } });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic passphrase" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    });
    expect(auth.login).toHaveBeenCalledWith("student@example.test", "synthetic passphrase");
    expect(await screen.findByRole("heading", { name: "My dashboard" })).toBeVisible();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    });
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(auth.logout).toHaveBeenCalledOnce();
  });
  it("keeps a student out of the Chief Librarian approvals screen", async () => {
    auth.me.mockResolvedValue(student);
    show("/app/approvals");
    expect(await screen.findByText("Only the Chief Librarian can view approvals.")).toBeVisible();
    expect(library.approvals).not.toHaveBeenCalled();
  });
  it.each(["librarian", "co_librarian", "teacher", "student"])(
    "loads the correct dashboard API for %s",
    async (role) => {
      auth.me.mockResolvedValue(student);
      library.profile.mockResolvedValue({ ...student, role });
      show("/app");
      const staff = role === "librarian" || role === "co_librarian";
      expect(
        await screen.findByRole("heading", { name: staff ? "Dashboard" : "My dashboard" }),
      ).toBeVisible();
      await waitFor(() => expect(staff ? library.dashboard : library.myLoans).toHaveBeenCalled());
    },
  );
  it("preserves all 18 routes in MERN mode", () => {
    for (const path of [
      "/",
      "/login",
      "/register",
      "/forgot",
      "/app",
      ...[
        "about",
        "announcements",
        "approvals",
        "books",
        "fines",
        "issue",
        "members",
        "my-books",
        "my-fines",
        "notifications",
        "reports",
        "returns",
        "settings",
      ].map((name) => "/app/" + name),
    ]) {
      const route = matchRoutes(routes, path)?.at(-1)?.route;
      expect(route?.path).not.toBe("*");
      expect(route?.Component ?? route?.lazy).toBeTypeOf("function");
    }
  });
  it("requests recovery by email and displays a generic response", async () => {
    auth.recover.mockResolvedValue(undefined);
    show("/forgot");
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "student@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Send recovery link" }));
    expect(
      await screen.findByText("If the account is eligible, a link will arrive by email."),
    ).toBeVisible();
    expect(auth.recover).toHaveBeenCalledWith("student@example.test");
  });
  it("consumes the emailed reset fragment in the recovery form", async () => {
    auth.reset.mockResolvedValue(undefined);
    window.history.replaceState(null, "", "/forgot#reset=synthetic-reset");
    show("/forgot");
    const password = "synthetic new passphrase";
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: password } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: password } });
    fireEvent.click(screen.getByRole("button", { name: "Set password" }));
    expect(
      await screen.findByText("Password set. You can sign in if your account is active."),
    ).toBeVisible();
    expect(window.location.hash).toBe("");
    expect(auth.reset).toHaveBeenCalledWith("synthetic-reset", password);
  });
  it("submits Co-Librarian enrollment without legacy recovery fields", async () => {
    auth.academics.mockResolvedValue({ categories: [], branches: [], years: [] });
    auth.register.mockResolvedValue({ emailVerificationRequired: true });
    show("/register");
    fireEvent.click(screen.getByRole("button", { name: "Co-Librarian" }));
    const fields = {
      "Full name": "Synthetic Staff",
      Email: "staff@example.test",
      "Mobile (10 digits)": "9000000000",
      "Password (min 15)": "synthetic passphrase",
      "Staff ID": "TEST-STF",
    };
    for (const [label, value] of Object.entries(fields)) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    expect(screen.queryByLabelText(/recovery pin/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(
      await screen.findByText(
        "Registration submitted. If accepted, complete the emailed setup link and obtain Chief Librarian approval before signing in.",
      ),
    ).toBeVisible();
    expect(auth.register).toHaveBeenCalledWith(
      expect.objectContaining({
        email: fields.Email,
        programRole: "co_librarian",
        rollNumber: fields["Staff ID"],
      }),
    );
  });
  it("explains normal password login when email verification is disabled", async () => {
    auth.options.mockResolvedValue({
      emailVerificationRequired: false,
      emailRecoveryAvailable: false,
    });
    show("/login");
    expect(
      await screen.findByText(/Sign in with your registered email and password/),
    ).toBeVisible();
    expect(screen.queryByText(/New accounts must complete the emailed setup link/)).toBeNull();
  });
  it("shows normal sign-in instructions after password-only teacher registration", async () => {
    auth.academics.mockResolvedValue({ categories: [], branches: [], years: [] });
    auth.register.mockResolvedValue({ emailVerificationRequired: false });
    show("/register");
    fireEvent.click(screen.getByRole("button", { name: "Teacher" }));
    const values = {
      "Full name": "Synthetic Teacher",
      Email: "teacher-new@example.test",
      "Mobile (10 digits)": "9000000000",
      "Password (min 15)": "synthetic passphrase",
      "Staff ID": "TEST-TEACHER",
    };
    for (const [label, value] of Object.entries(values)) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(
      await screen.findByText(
        "Registration submitted. If accepted, you can sign in with your email and password.",
      ),
    ).toBeVisible();
  });
  it("recovers the student academic dropdown after a failed API request", async () => {
    auth.academics.mockRejectedValueOnce({ code: "ERR_NETWORK" }).mockResolvedValueOnce({
      categories: [{ id: 1, name: "Synthetic category" }],
      branches: [{ id: 2, category_id: 1, name: "Synthetic branch", code: "TEST" }],
      years: [{ id: 3, category_id: 1, label: "Synthetic year" }],
    });
    show("/register");
    expect(await screen.findByText(/Could not connect to the library service/)).toBeVisible();
    expect(screen.getByLabelText("Category")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Create account" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry loading academic choices" }));
    expect(await screen.findByRole("option", { name: "Synthetic category" })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "1" } });
    expect(await screen.findByRole("option", { name: "Synthetic branch (TEST)" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Synthetic year" })).toBeVisible();
    expect(auth.academics).toHaveBeenCalledTimes(2);
  });

  it("explains genuinely empty academic settings without blocking staff registration", async () => {
    auth.academics.mockResolvedValue({ categories: [], branches: [], years: [] });
    show("/register");
    expect(
      await screen.findByText(
        "No academic categories are available. Please contact the librarian.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Create account" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Teacher" }));
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
  });
});
