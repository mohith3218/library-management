import { Link, Outlet, useLoaderData, useMatches, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  LayoutDashboard,
  BookOpen,
  Users,
  UserCheck,
  ArrowRightLeft,
  RotateCcw,
  IndianRupee,
  Bell,
  Megaphone,
  FileBarChart,
  Settings,
  Info,
  Library,
  Wallet,
  MoreHorizontal,
  LogOut,
  X,
} from "lucide-react";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtAuth, jwtMode, unauthorized } from "@/integrations/jwt-auth";
import { apiMessage, libraryApi } from "@/integrations/library-api";
import { startLibrarySocket } from "@/integrations/library-socket";
import { AuthContext, isStaffRole } from "@/lib/auth-context";
import { Empty, Logo, Spinner, useRealtime } from "@/lib/ui";
import { APP_NAME, brandSubtitle } from "@/lib/branding";
const NAV = [
  { to: "/app", label: "Dashboard", icon: LayoutDashboard, roles: "all" },
  { to: "/app/books", label: "Books", icon: BookOpen, roles: "all" },
  { to: "/app/members", label: "Members", icon: Users, roles: "staff" },
  { to: "/app/issue", label: "Issue", icon: ArrowRightLeft, roles: "staff" },
  { to: "/app/returns", label: "Return / Renew", icon: RotateCcw, roles: "staff" },
  { to: "/app/fines", label: "Fines", icon: IndianRupee, roles: "staff" },
  { to: "/app/approvals", label: "Approvals", icon: UserCheck, roles: "chief" },
  { to: "/app/my-books", label: "My Books", icon: Library, roles: "member" },
  { to: "/app/my-fines", label: "My Fines", icon: Wallet, roles: "student" },
  { to: "/app/notifications", label: "Notifications", icon: Bell, roles: "all" },
  { to: "/app/announcements", label: "Announcements", icon: Megaphone, roles: "all" },
  { to: "/app/reports", label: "Reports", icon: FileBarChart, roles: "staff" },
  { to: "/app/settings", label: "Settings", icon: Settings, roles: "all" },
  { to: "/app/about", label: "About", icon: Info, roles: "all" },
];
function allowed(i, role) {
  const staff = isStaffRole(role);
  if (i.roles === "all") return true;
  if (i.roles === "staff") return staff;
  if (i.roles === "chief") return role === "librarian";
  if (i.roles === "member") return !staff;
  return role === "student";
}
const roleLabel = (r) =>
  r === "librarian"
    ? "Chief Librarian"
    : r === "co_librarian"
      ? "Co-Librarian"
      : r[0].toUpperCase() + r.slice(1);
export default function Shell() {
  const { userId } = useLoaderData();
  const navigate = useNavigate();
  const activePage = useMatches().at(-1)?.id;
  const [profile, setProfile] = useState(null);
  const [role, setRole] = useState(null);
  const [unread, setUnread] = useState(0);
  const [more, setMore] = useState(false);
  const [profileError, setProfileError] = useState("");
  const profileId = profile?.id;
  useEffect(() => {
    if (jwtMode && profileId === userId) {
      return startLibrarySocket(() => void navigate("/login", { replace: true }));
    }
  }, [profileId, userId, navigate]);
  const signOut = useCallback(async () => {
    try {
      if (jwtMode) await jwtAuth.logout();
      else await getSupabase().auth.signOut();
    } catch (error) {
      toast.error(apiMessage(error));
      return;
    }
    void navigate("/login", { replace: true });
  }, [navigate]);
  const refresh = useCallback(async () => {
    if (jwtMode) {
      try {
        const data = await libraryApi.profile();
        setProfile(data);
        setRole(data.role);
        setProfileError("");
      } catch (error) {
        if (unauthorized(error)) void navigate("/login", { replace: true });
        else setProfileError(apiMessage(error));
      }
      return;
    }
    const [{ data: p }, { data: r }] = await Promise.all([
      getSupabase().from("profiles").select("*").eq("id", userId).maybeSingle(),
      getSupabase().from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
    ]);
    if (!p || p.status !== "active") {
      toast.error(
        p?.status === "suspended"
          ? "Your account has been suspended."
          : "Your account is not active yet.",
      );
      await signOut();
      return;
    }
    setProfile(p);
    setRole(r?.role ?? "student");
  }, [userId, signOut, navigate]);
  const loadUnread = useCallback(async () => {
    if (jwtMode) {
      try {
        setUnread((await libraryApi.unread()).count);
      } catch {
        /* Keep the last successful count. */
      }
      return;
    }
    const { count } = await getSupabase()
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("read", false)
      .or(`user_id.eq.${userId},user_id.is.null`);
    setUnread(count ?? 0);
  }, [userId]);
  useEffect(() => {
    void refresh();
    void loadUnread();
  }, [refresh, loadUnread]);
  const live = useRealtime(["notifications"], () => void loadUnread(), "shell");
  useRealtime(["profile"], () => void refresh(), "socket-profile", false);
  if (!profile || !role) {
    if (profileError)
      return (
        <div className="p-6">
          <p role="alert">{profileError}</p>
          <button className="btn-secondary" onClick={() => void refresh()}>
            Retry
          </button>
        </div>
      );
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }
  if (profile.must_change_password) return <ForceChange onDone={refresh} />;
  const items = NAV.filter((i) => allowed(i, role));
  const tabs = items.slice(0, 4);
  const rest = items.slice(4);
  const isActive = (to) => activePage === to;
  const currentPage = NAV.find((item) => isActive(item.to));
  return (
    <AuthContext.Provider value={{ userId, profile, role, refresh, signOut }}>
      <div className="min-h-screen md:flex">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-border bg-card md:flex">
          <div className="flex items-center gap-3 p-5">
            <Logo />
            <div>
              <p className="font-heading font-bold">{APP_NAME}</p>
              <p className="text-[11px] text-muted-foreground">{brandSubtitle}</p>
            </div>
          </div>
          <nav className="flex-1 space-y-1 overflow-y-auto px-3">
            {items.map((i) => (
              <Link
                key={i.to}
                to={i.to}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${isActive(i.to) ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground"}`}
              >
                <i.icon className="h-4 w-4" /> {i.label}
                {i.to === "/app/notifications" && unread > 0 && (
                  <span className="ml-auto rounded-full bg-primary px-2 text-[10px] text-primary-foreground">
                    {unread}
                  </span>
                )}
              </Link>
            ))}
          </nav>
          <div className="border-t border-border p-4">
            <p className="truncate text-sm font-medium">{profile.name}</p>
            <p className="text-xs text-gold">{roleLabel(role)}</p>
            <button
              className="mt-3 flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
              onClick={signOut}
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-background/85 px-4 py-3 backdrop-blur">
            <div className="flex items-center gap-2 md:hidden">
              <Logo size={32} />
              <span className="font-heading font-bold">{APP_NAME}</span>
            </div>
            <div className="hidden text-sm text-muted-foreground md:block">
              Hello, {profile.name.split(" ")[0]}
            </div>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span
                  className={`h-2 w-2 rounded-full ${live ? "bg-success" : "bg-muted-foreground"}`}
                />{" "}
                {live ? "Live" : jwtMode ? "Refreshes periodically" : "Offline"}
              </span>
              <Link
                to="/app/notifications"
                aria-label="Notifications"
                className="relative rounded-lg p-1.5 hover:bg-secondary"
              >
                <Bell className="h-5 w-5" />
                {unread > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] leading-4 text-primary-foreground">
                    {unread}
                  </span>
                )}
              </Link>
            </div>
          </header>
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-5 md:pb-10">
            {currentPage && !allowed(currentPage, role) ? (
              <Empty
                text={
                  currentPage.roles === "chief"
                    ? "Only the Chief Librarian can view approvals."
                    : "This page is unavailable for your role."
                }
              />
            ) : (
              <Outlet />
            )}
          </main>
        </div>

        <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-card/95 backdrop-blur md:hidden">
          {tabs.map((i) => (
            <Link
              key={i.to}
              to={i.to}
              className={`flex flex-col items-center gap-0.5 py-2 text-[10px] ${isActive(i.to) ? "text-primary" : "text-muted-foreground"}`}
            >
              <i.icon className="h-5 w-5" /> {i.label.split(" ")[0]}
            </Link>
          ))}
          <button
            onClick={() => setMore(true)}
            className="flex flex-col items-center gap-0.5 py-2 text-[10px] text-muted-foreground"
          >
            <MoreHorizontal className="h-5 w-5" /> More
          </button>
        </nav>

        {more && (
          <div
            className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm md:hidden"
            onClick={() => setMore(false)}
          >
            <div
              className="card-surface absolute inset-x-0 bottom-0 rounded-b-none p-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between">
                <p className="font-semibold">
                  {profile.name} · <span className="text-gold">{roleLabel(role)}</span>
                </p>
                <button aria-label="Close" onClick={() => setMore(false)}>
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {rest.map((i) => (
                  <Link
                    key={i.to}
                    to={i.to}
                    onClick={() => setMore(false)}
                    className="flex flex-col items-center gap-1 rounded-xl bg-secondary p-3 text-center text-xs"
                  >
                    <i.icon className="h-5 w-5" /> {i.label}
                  </Link>
                ))}
                <button
                  onClick={signOut}
                  className="flex flex-col items-center gap-1 rounded-xl bg-secondary p-3 text-xs"
                >
                  <LogOut className="h-5 w-5" /> Sign out
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AuthContext.Provider>
  );
}
function ForceChange({ onDone }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (pw.length < 6) return toast.error("Password must be at least 6 characters");
    if (pw !== pw2) return toast.error("Passwords do not match");
    setBusy(true);
    const { data } = await getSupabase().auth.getUser();
    const { error } = await getSupabase().auth.updateUser({ password: pw });
    if (error) {
      setBusy(false);
      return toast.error(error.message);
    }
    await getSupabase()
      .from("profiles")
      .update({ must_change_password: false })
      .eq("id", data.user.id);
    toast.success("Password updated");
    setBusy(false);
    await onDone();
  }
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={submit} className="card-surface w-full max-w-md space-y-4 p-6">
        <Logo />
        <h1 className="text-xl font-bold">Set a new password</h1>
        <p className="text-sm text-muted-foreground">
          Your password was reset by the library. Choose a new one to continue.
        </p>
        <input
          type="password"
          className="input-field"
          placeholder="New password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
        <input
          type="password"
          className="input-field"
          placeholder="Confirm new password"
          value={pw2}
          onChange={(e) => setPw2(e.target.value)}
        />
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Spinner />} Save password
        </button>
      </form>
    </div>
  );
}
