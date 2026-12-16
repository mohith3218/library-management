import { createBrowserRouter, redirect } from "react-router-dom";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtAuth, jwtMode, unauthorized } from "./integrations/jwt-auth";
import { APP_TITLE } from "./lib/branding";
import { LoadingPage, NotFound, Root, RouteError } from "./route-layout";
import Shell from "./routes/app";
import Forgot from "./routes/forgot";
import Landing from "./routes/index";
import Login from "./routes/login";
import Register from "./routes/register";
const page = (title, description) => ({ title, description });
export const routes = [
  {
    Component: Root,
    ErrorBoundary: RouteError,
    HydrateFallback: LoadingPage,
    children: [
      {
        index: true,
        Component: Landing,
        handle: page(APP_TITLE, "Borrow, return, renew and track library books."),
      },
      {
        path: "login",
        Component: Login,
        handle: page("Sign in — LibFlow 360", "Sign in to your library account."),
      },
      {
        path: "register",
        Component: Register,
        handle: page(
          "Create account — LibFlow 360",
          "Register as a student, teacher or co-librarian.",
        ),
      },
      {
        path: "forgot",
        Component: Forgot,
        handle: page(
          "Forgot password — LibFlow 360",
          jwtMode
            ? "Recover your library account by email."
            : "Recover your library account with your security question and PIN.",
        ),
      },
      {
        path: "app",
        Component: Shell,
        loader: async () => {
          if (jwtMode) {
            try {
              return { userId: (await jwtAuth.me()).id };
            } catch (error) {
              if (unauthorized(error)) return redirect("/login");
              throw error;
            }
          }
          const { data } = await getSupabase().auth.getUser();
          if (!data.user) return redirect("/login");
          return { userId: data.user.id };
        },
        children: [
          {
            index: true,
            id: "/app",
            lazy: async () => ({ Component: (await import("./routes/app.index")).default }),
            handle: page("Dashboard — LibFlow 360", "Library loans, overdue books and fines."),
          },
          {
            path: "about",
            id: "/app/about",
            lazy: async () => ({ Component: (await import("./routes/app.about")).default }),
            handle: page("About — LibFlow 360", "About the LibFlow 360 digital library project."),
          },
          {
            path: "announcements",
            id: "/app/announcements",
            lazy: async () => ({ Component: (await import("./routes/app.announcements")).default }),
            handle: page("Announcements — LibFlow 360", "News and notices from the library."),
          },
          {
            path: "approvals",
            id: "/app/approvals",
            lazy: async () => ({ Component: (await import("./routes/app.approvals")).default }),
            handle: page("Approvals — LibFlow 360", "Approve or reject co-librarian requests."),
          },
          {
            path: "books",
            id: "/app/books",
            lazy: async () => ({ Component: (await import("./routes/app.books")).default }),
            handle: page(
              "Books — LibFlow 360",
              "Search the library catalogue and check available copies.",
            ),
          },
          {
            path: "fines",
            id: "/app/fines",
            lazy: async () => ({ Component: (await import("./routes/app.fines")).default }),
            handle: page("Fines — LibFlow 360", "Track and collect overdue fines."),
          },
          {
            path: "issue",
            id: "/app/issue",
            lazy: async () => ({ Component: (await import("./routes/app.issue")).default }),
            handle: page("Issue book — LibFlow 360", "Issue a book to a student or teacher."),
          },
          {
            path: "members",
            id: "/app/members",
            lazy: async () => ({ Component: (await import("./routes/app.members")).default }),
            handle: page("Members — LibFlow 360", "Manage library members."),
          },
          {
            path: "my-books",
            id: "/app/my-books",
            lazy: async () => ({ Component: (await import("./routes/app.my-books")).default }),
            handle: page("My books — LibFlow 360", "Your current and past library loans."),
          },
          {
            path: "my-fines",
            id: "/app/my-fines",
            lazy: async () => ({ Component: (await import("./routes/app.my-fines")).default }),
            handle: page("My fines — LibFlow 360", "Your library fines, paid and pending."),
          },
          {
            path: "notifications",
            id: "/app/notifications",
            lazy: async () => ({ Component: (await import("./routes/app.notifications")).default }),
            handle: page("Notifications — LibFlow 360", "Due-date reminders and library alerts."),
          },
          {
            path: "reports",
            id: "/app/reports",
            lazy: async () => ({ Component: (await import("./routes/app.reports")).default }),
            handle: page("Reports — LibFlow 360", "Activity log, overdue report and data backup."),
          },
          {
            path: "returns",
            id: "/app/returns",
            lazy: async () => ({ Component: (await import("./routes/app.returns")).default }),
            handle: page(
              "Return & renew — LibFlow 360",
              "Return or renew books currently on loan.",
            ),
          },
          {
            path: "settings",
            id: "/app/settings",
            lazy: async () => ({ Component: (await import("./routes/app.settings")).default }),
            handle: page("Settings — LibFlow 360", "Your profile, password and library rules."),
          },
        ],
      },
      {
        path: "*",
        Component: NotFound,
        handle: page("Page not found — LibFlow 360", "The requested page could not be found."),
      },
    ],
  },
];
export const getRouter = () => createBrowserRouter(routes);
