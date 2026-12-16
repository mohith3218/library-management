import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtMode } from "@/integrations/jwt-auth";
import { apiResult, libraryApi } from "@/integrations/library-api";
import { isStaffRole, useAuth } from "@/lib/auth-context";
import {
  Empty,
  ErrorBox,
  Modal,
  PageHeader,
  SkeletonList,
  Spinner,
  fmtDate,
  useRealtime,
} from "@/lib/ui";
export default function Announcements() {
  const { role, userId } = useAuth();
  const staff = isStaffRole(role);
  const [rows, setRows] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: "", body: "", priority: "NORMAL" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await (jwtMode
      ? apiResult(libraryApi.announcements())
      : getSupabase()
          .from("announcements")
          .select("*")
          .order("posted_at", { ascending: false })
          .limit(100));
    if (error) {
      setLoadError(error.message);
      return;
    }
    setLoadError("");
    setRows(data ?? []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useRealtime(["announcements"], () => void load(), "ann");
  async function post(e) {
    e.preventDefault();
    if (!f.title.trim() || !f.body.trim()) return toast.error("Title and message are required");
    setBusy(true);
    const { error } = await (jwtMode
      ? apiResult(
          libraryApi.postAnnouncement({
            title: f.title.trim(),
            body: f.body.trim(),
            priority: f.priority,
          }),
        )
      : getSupabase()
          .from("announcements")
          .insert({
            title: f.title.trim(),
            body: f.body.trim(),
            priority: f.priority,
            posted_by: userId,
          }));
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Announcement posted");
    setOpen(false);
    setF({ title: "", body: "", priority: "NORMAL" });
    void load();
  }
  async function del(id) {
    const { error } = await (jwtMode
      ? apiResult(libraryApi.removeAnnouncement(id))
      : getSupabase().from("announcements").delete().eq("id", id));
    if (error) return toast.error(error.message);
    toast.success("Deleted");
    void load();
  }
  return (
    <>
      <PageHeader
        title="Announcements"
        right={
          staff && (
            <button className="btn-primary" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> Post
            </button>
          )
        }
      />
      {loadError ? (
        <ErrorBox text={loadError} onRetry={load} />
      ) : !rows ? (
        <SkeletonList />
      ) : !rows.length ? (
        <Empty text="No announcements yet" />
      ) : (
        <div className="space-y-3">
          {rows.map((a) => (
            <div
              key={a.id}
              className={`card-surface p-4 ${a.priority === "IMPORTANT" ? "border-primary/50" : ""}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold">
                  {a.priority === "IMPORTANT" && (
                    <span className="badge mr-2 text-primary">Important</span>
                  )}
                  {a.title}
                </p>
                {staff && (
                  <button
                    aria-label="Delete"
                    onClick={() => del(a.id)}
                    className="rounded-lg p-1 hover:bg-secondary"
                  >
                    <Trash2 className="h-4 w-4 text-primary" />
                  </button>
                )}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{a.body}</p>
              <p className="mt-2 text-xs text-muted-foreground">{fmtDate(a.posted_at)}</p>
            </div>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="New announcement">
        <form onSubmit={post} className="space-y-3">
          <input
            className="input-field"
            placeholder="Title"
            value={f.title}
            onChange={(e) => setF({ ...f, title: e.target.value })}
          />
          <textarea
            className="input-field min-h-28"
            placeholder="Message"
            value={f.body}
            onChange={(e) => setF({ ...f, body: e.target.value })}
          />
          <select
            className="input-field"
            value={f.priority}
            onChange={(e) => setF({ ...f, priority: e.target.value })}
          >
            <option value="NORMAL">Normal</option>
            <option value="IMPORTANT">Important</option>
          </select>
          <button className="btn-primary w-full" disabled={busy}>
            {busy && <Spinner />} Post
          </button>
        </form>
      </Modal>
    </>
  );
}
