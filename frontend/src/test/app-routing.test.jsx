import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, matchRoutes, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "@/router";
import { NotFound } from "@/route-layout";
const auth = vi.hoisted(() => ({ me: vi.fn(), options: vi.fn() }));
vi.mock("@/integrations/jwt-auth", () => ({
  jwtAuth: auth,
  unauthorized: (error) => error?.message === "No session",
}));
const pages = [
  "/",
  "/login",
  "/register",
  "/forgot",
  "/app",
  "/app/about",
  "/app/announcements",
  "/app/approvals",
  "/app/books",
  "/app/fines",
  "/app/issue",
  "/app/members",
  "/app/my-books",
  "/app/my-fines",
  "/app/notifications",
  "/app/reports",
  "/app/returns",
  "/app/settings",
];
describe("LibFlow 360 routing", () => {
  beforeEach(() => {
    auth.me.mockRejectedValue(new Error("No session"));
    auth.options.mockResolvedValue({
      emailVerificationRequired: true,
      emailRecoveryAvailable: true,
    });
  });
  it.each(pages)("resolves the page at %s", async (path) => {
    const route = matchRoutes(routes, path)?.at(-1)?.route;
    expect(route?.Component ?? route?.lazy).toBeTypeOf("function");
    expect(route?.Component).not.toBe(NotFound);
    if (path.startsWith("/app")) expect(route?.id).toBe(path);
    if (typeof route?.lazy === "function") {
      expect((await route.lazy()).Component).toBeTypeOf("function");
    }
  });
  it("renders the landing page and follows the sign-in and password-recovery links", async () => {
    const router = createMemoryRouter(routes);
    render(<RouterProvider router={router} />);
    expect(await screen.findByText("Digital Library Management System")).toBeVisible();
    fireEvent.click(await screen.findByRole("link", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    fireEvent.click(screen.getByRole("link", { name: "Forgot password?" }));
    expect(await screen.findByRole("heading", { name: "Forgot password" })).toBeVisible();
    expect(document.title).toBe("Forgot password — LibFlow 360");
  });
  it("redirects an unauthenticated deep link to sign in", async () => {
    const router = createMemoryRouter(routes, { initialEntries: ["/app/reports"] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/login");
  });
  it("shows the 404 page for unknown paths", async () => {
    const router = createMemoryRouter(routes, { initialEntries: ["/unknown"] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
  });
});
