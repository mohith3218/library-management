import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtMode } from "@/integrations/jwt-auth";
import { apiResult, libraryApi } from "@/integrations/library-api";
import { isStaffRole, useAuth } from "@/lib/auth-context";
import {
  Empty,
  ErrorBox,
  PageHeader,
  SkeletonList,
  errText,
  fmtDate,
  loadSettings,
  rupee,
  useRealtime,
} from "@/lib/ui";
export default function Dashboard() {
  const { role } = useAuth();
  return isStaffRole(role) ? <StaffDash /> : <MemberDash />;
}
function Stat({ label, value, tone }) {
  return (
    <div className="card-surface p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-1 font-heading text-2xl font-bold ${tone ?? ""}`}>{value}</p>
    </div>
  );
}
function LoanRow({ t, warnDays }) {
  const daysLeft = Math.ceil((new Date(t.due_date).getTime() - Date.now()) / 86400000);
  const soon = warnDays !== undefined && !t.is_overdue && daysLeft <= warnDays;
  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${t.is_overdue ? "border-primary/50 bg-primary/10" : soon ? "border-gold/50" : "border-border"}`}
    >
      <div className="min-w-0">
        <p className="truncate font-medium">{t.book_title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {t.member_name}
          {t.roll_number ? ` · ${t.roll_number}` : ""}
        </p>
      </div>
      <div className="shrink-0 text-right text-xs">
        <p>Due {fmtDate(t.due_date)}</p>
        {t.is_overdue ? (
          <p className="text-primary">
            {t.late_days}d late · {rupee(t.fine_amount)}
          </p>
        ) : soon ? (
          <p className="text-gold">Due soon</p>
        ) : null}
      </div>
    </div>
  );
}
function StaffDash() {
  const [stats, setStats] = useState(null);
  const [latest, setLatest] = useState([]);
  const [overdue, setOverdue] = useState([]);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    try {
      if (jwtMode) {
        const { data, error } = await apiResult(libraryApi.dashboard());
        if (!data) throw error;
        setStats(data.stats);
        setLatest(data.recent);
        setOverdue(data.overdue);
        setErr("");
        return;
      }
      const [s, l, o] = await Promise.all([
        getSupabase().rpc("dashboard_stats"),
        getSupabase()
          .from("v_transactions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(5),
        getSupabase()
          .from("v_transactions")
          .select("*")
          .eq("is_overdue", true)
          .eq("status", "issued")
          .order("due_date")
          .limit(20),
      ]);
      if (s.error) throw s.error;
      setStats(s.data);
      setLatest(l.data ?? []);
      setOverdue(o.data ?? []);
      setErr("");
    } catch (e) {
      setErr(errText(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useRealtime(
    jwtMode ? ["books", "transactions", "fines", "members"] : ["books", "transactions", "fines"],
    () => void load(),
    "dash",
  );
  if (err) return <ErrorBox text={err} onRetry={load} />;
  return (
    <>
      <PageHeader title="Dashboard" subtitle="Live overview of the library" />
      {!stats ? (
        <SkeletonList rows={3} />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Stat label="Titles" value={stats.total_books} />
          <Stat label="Members" value={stats.total_members} />
          <Stat label="Currently issued" value={stats.issued} />
          <Stat label="Overdue" value={stats.overdue} tone="text-primary" />
          <Stat label="Fines collected" value={rupee(stats.fines_collected)} tone="text-success" />
          <Stat label="Fines pending" value={rupee(stats.fines_pending)} tone="text-gold" />
        </div>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 font-semibold">Latest loans</h2>
          <div className="space-y-2">
            {latest.length ? (
              latest.map((t) => <LoanRow key={t.id} t={t} />)
            ) : (
              <Empty text="No loans yet" />
            )}
          </div>
        </section>
        <section>
          <h2 className="mb-3 font-semibold">Overdue</h2>
          <div className="space-y-2">
            {overdue.length ? (
              overdue.map((t) => (
                <div key={t.id}>
                  <LoanRow t={t} />
                  {t.member_phone && (
                    <a href={`tel:${t.member_phone}`} className="ml-3 text-xs text-gold">
                      Call {t.member_phone}
                    </a>
                  )}
                </div>
              ))
            ) : (
              <Empty text="Nothing overdue" />
            )}
          </div>
        </section>
      </div>
    </>
  );
}
function MemberDash() {
  const { userId, role } = useAuth();
  const [loans, setLoans] = useState(null);
  const [pending, setPending] = useState(0);
  const [ann, setAnn] = useState([]);
  const [warn, setWarn] = useState(2);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (jwtMode) {
      const { data, error } = await apiResult(
        Promise.all([libraryApi.myLoans(), libraryApi.myFines(), libraryApi.announcements()]),
      );
      if (!data) {
        setError(error?.message ?? "Unable to load your dashboard.");
        return;
      }
      const [loans, fines, notices] = data;
      setLoans(
        loans
          .filter((l) => l.status === "issued")
          .sort((a, b) => a.due_date.localeCompare(b.due_date)),
      );
      setPending(fines.filter((f) => !f.paid).reduce((sum, f) => sum + f.amount, 0));
      setAnn(notices.slice(0, 3));
      setError("");
      return;
    }
    const [l, f, a] = await Promise.all([
      getSupabase()
        .from("v_transactions")
        .select("*")
        .eq("member_id", userId)
        .eq("status", "issued")
        .order("due_date"),
      getSupabase()
        .from("fines")
        .select("amount, transactions!inner(member_id)")
        .eq("paid", false)
        .eq("transactions.member_id", userId),
      getSupabase()
        .from("announcements")
        .select("*")
        .order("posted_at", { ascending: false })
        .limit(3),
    ]);
    setLoans(l.data ?? []);
    setPending((f.data ?? []).reduce((s, r) => s + Number(r.amount), 0));
    setAnn(a.data ?? []);
  }, [userId]);
  useEffect(() => {
    void load();
    loadSettings()
      .then((s) => setWarn(s.warning_days_before_due))
      .catch(() => {});
  }, [load]);
  useRealtime(["transactions", "fines", "announcements"], () => void load(), "mdash");
  useRealtime(
    ["settings"],
    () => {
      loadSettings()
        .then((s) => setWarn(s.warning_days_before_due))
        .catch(() => {});
    },
    "socket-member-rules",
    false,
  );
  if (error) return <ErrorBox text={error} onRetry={load} />;
  return (
    <>
      <PageHeader title="My dashboard" subtitle="Your loans, fines and news" />
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Books with me" value={loans?.length ?? "—"} />
        {role === "student" && (
          <Stat label="Pending fines" value={rupee(pending)} tone="text-gold" />
        )}
      </div>
      <h2 className="mb-3 mt-6 font-semibold">Active loans</h2>
      {!loans ? (
        <SkeletonList />
      ) : loans.length ? (
        <div className="space-y-2">
          {loans.map((t) => (
            <LoanRow key={t.id} t={t} warnDays={warn} />
          ))}
        </div>
      ) : (
        <Empty text="You have no books issued" />
      )}
      <h2 className="mb-3 mt-6 font-semibold">Latest announcements</h2>
      {ann.length ? (
        <div className="space-y-2">
          {ann.map((a) => (
            <div key={a.id} className="card-surface p-4">
              <p className="font-medium">
                {a.priority === "IMPORTANT" && (
                  <span className="badge mr-2 text-primary">Important</span>
                )}
                {a.title}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">{a.body}</p>
            </div>
          ))}
        </div>
      ) : (
        <Empty text="No announcements" />
      )}
    </>
  );
}
