import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtMode } from "@/integrations/jwt-auth";
import { apiResult, libraryApi } from "@/integrations/library-api";
import { useAuth } from "@/lib/auth-context";
import { accountApi } from "@/integrations/supabase/account-api";
import {
  Confirm,
  Empty,
  ErrorBox,
  Modal,
  PageHeader,
  SkeletonList,
  Spinner,
  useDebounced,
  useRealtime,
} from "@/lib/ui";
export default function Members() {
  const { role: myRole, userId } = useAuth();
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [add, setAdd] = useState(false);
  const [del, setDel] = useState(null);
  const [temp, setTemp] = useState(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    role: "student",
    roll_number: "",
    department: "",
  });
  const load = useCallback(async () => {
    if (jwtMode) {
      const { data, error } = await apiResult(libraryApi.members(dq.trim(), status));
      if (error) {
        setErr(error.message);
        return;
      }
      setErr("");
      setRows(data ?? []);
      return;
    }
    let query = getSupabase().from("profiles").select("*").order("name").limit(200);
    if (status) query = query.eq("status", status);
    if (dq.trim()) {
      const s = dq.trim().replace(/[,()]/g, " ");
      query = query.or(
        `name.ilike.%${s}%,email.ilike.%${s}%,roll_number.ilike.%${s}%,phone.ilike.%${s}%`,
      );
    }
    const [{ data, error }, { data: roles }] = await Promise.all([
      query,
      getSupabase().from("user_roles").select("user_id,role"),
    ]);
    if (error) {
      setErr(error.message);
      return;
    }
    const rm = new Map((roles ?? []).map((r) => [r.user_id, r.role]));
    setErr("");
    setRows((data ?? []).map((p) => ({ ...p, role: rm.get(p.id) ?? null })));
  }, [dq, status]);
  useEffect(() => {
    void load();
  }, [load]);
  useRealtime(["members"], load, "socket-members", false);
  async function setStat(p, s) {
    const { error } = await (jwtMode
      ? apiResult(libraryApi.memberStatus(p.id, s))
      : getSupabase().from("profiles").update({ status: s }).eq("id", p.id));
    if (error) return toast.error(error.message);
    toast.success(s === "active" ? "Member activated" : "Member suspended");
    void load();
  }
  async function create(e) {
    e.preventDefault();
    if (
      f.name.trim().length < 2 ||
      !/^\S+@\S+\.\S+$/.test(f.email) ||
      !/^\d{10}$/.test(f.phone) ||
      (!jwtMode && f.password.length < 6)
    )
      return toast.error(
        jwtMode
          ? "Check name, email and 10-digit mobile"
          : "Check name, email, 10-digit mobile and password (min 6)",
      );
    setBusy(true);
    try {
      if (jwtMode) {
        const { error } = await apiResult(
          libraryApi.invite({
            name: f.name.trim(),
            email: f.email.trim(),
            phone: f.phone,
            role: f.role,
            rollNumber: f.roll_number,
            department: f.department,
          }),
        );
        if (error) toast.error(error.message);
        else {
          toast.success("Member added. An enrollment link was requested.");
          setAdd(false);
          void load();
        }
        return;
      }
      const r = await accountApi.createMember({ ...f, name: f.name.trim(), email: f.email.trim() });
      if (!r.ok) toast.error(r.message);
      else {
        toast.success("Member added");
        setAdd(false);
        void load();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!del) return;
    setBusy(true);
    try {
      if (jwtMode) {
        const { error } = await apiResult(libraryApi.archiveMember(del.id));
        if (error) toast.error(error.message);
        else {
          toast.success("Member archived");
          setDel(null);
          void load();
        }
        setBusy(false);
        return;
      }
      const r = await accountApi.deleteMember({ userId: del.id });
      if (!r.ok) toast.error(r.message);
      else {
        toast.success("Member deleted");
        setDel(null);
        void load();
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
    setBusy(false);
  }
  async function reset(p) {
    try {
      if (jwtMode) {
        const { error } = await apiResult(libraryApi.resetMember(p.id));
        if (error) toast.error(error.message);
        else toast.success("Password reset link requested");
        return;
      }
      const r = await accountApi.resetMemberPassword({ userId: p.id });
      if (!r.ok) toast.error(r.message);
      else setTemp(r.tempPassword);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <PageHeader
        title="Members"
        right={
          <button className="btn-primary" onClick={() => setAdd(true)}>
            <Plus className="h-4 w-4" /> Add member
          </button>
        }
      />
      <div className="mb-4 flex gap-2">
        <input
          className="input-field"
          placeholder="Search name, email, roll or phone"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          className="input-field w-36"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All</option>
          <option value="active">Active</option>
          <option value="pending">Pending</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>
      {err ? (
        <ErrorBox text={err} onRetry={load} />
      ) : !rows ? (
        <SkeletonList />
      ) : !rows.length ? (
        <Empty text="No members found" />
      ) : (
        <div className="space-y-2">
          {rows.map((p) => (
            <div key={p.id} className="card-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">
                    {p.name} <span className="text-xs text-gold">{p.role ?? ""}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {p.email} · {p.phone ?? "—"}
                    {p.roll_number ? ` · ${p.roll_number}` : ""}
                  </p>
                </div>
                <span
                  className={`badge ${p.status === "active" ? "text-success" : p.status === "suspended" ? "text-primary" : "text-gold"}`}
                >
                  {p.status}
                </span>
              </div>
              {p.id !== userId &&
                p.role !== "librarian" &&
                (!jwtMode ||
                  myRole === "librarian" ||
                  (p.role !== "co_librarian" && p.requested_role !== "co_librarian")) && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {p.status === "active" ? (
                      <button
                        className="btn-secondary text-xs"
                        onClick={() => setStat(p, "suspended")}
                      >
                        Suspend
                      </button>
                    ) : p.status === "pending" &&
                      (p.requested_role === "co_librarian" || p.role === "co_librarian") ? null : (
                      <button
                        className="btn-secondary text-xs"
                        onClick={() => setStat(p, "active")}
                      >
                        Activate
                      </button>
                    )}
                    {myRole === "librarian" && (
                      <button className="btn-secondary text-xs" onClick={() => reset(p)}>
                        Force reset password
                      </button>
                    )}
                    <button
                      className="btn-secondary text-xs text-primary"
                      onClick={() => setDel(p)}
                    >
                      Delete
                    </button>
                  </div>
                )}
            </div>
          ))}
        </div>
      )}
      <Modal open={add} onClose={() => setAdd(false)} title="Add member">
        <form onSubmit={create} className="space-y-3">
          <select className="input-field" value={f.role} onChange={set("role")}>
            <option value="student">Student</option>
            <option value="teacher">Teacher</option>
          </select>
          <input
            className="input-field"
            placeholder="Full name"
            value={f.name}
            onChange={set("name")}
          />
          <input
            className="input-field"
            type="email"
            placeholder="Email"
            value={f.email}
            onChange={set("email")}
          />
          <input
            className="input-field"
            inputMode="numeric"
            maxLength={10}
            placeholder="Mobile (10 digits)"
            value={f.phone}
            onChange={set("phone")}
          />
          <input
            className="input-field"
            placeholder={f.role === "student" ? "Roll number" : "Staff ID"}
            value={f.roll_number}
            onChange={set("roll_number")}
          />
          <input
            className="input-field"
            placeholder="Department"
            value={f.department}
            onChange={set("department")}
          />
          {!jwtMode && (
            <input
              className="input-field"
              type="password"
              placeholder="Temporary password (min 6)"
              value={f.password}
              onChange={set("password")}
            />
          )}
          <button className="btn-primary w-full" disabled={busy}>
            {busy && <Spinner />} Add member
          </button>
        </form>
      </Modal>
      <Confirm
        open={!!del}
        onClose={() => setDel(null)}
        title={jwtMode ? "Archive member" : "Delete member"}
        message={
          jwtMode ? `Archive the account for ${del?.name}?` : `Permanently delete ${del?.name}?`
        }
        onConfirm={remove}
        busy={busy}
        confirmText="Delete"
      />
      <Modal open={!!temp} onClose={() => setTemp(null)} title="Temporary password">
        <p className="text-sm text-muted-foreground">
          Share this once. The member must change it at next sign-in.
        </p>
        <p className="mt-3 rounded-xl bg-secondary p-3 text-center font-mono text-lg text-gold">
          {temp}
        </p>
      </Modal>
    </>
  );
}
