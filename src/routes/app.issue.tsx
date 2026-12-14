import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { AppRole, Book, Profile, SettingsMap } from "@/lib/types";
import { PageHeader, Spinner, fmtDate, loadSettings, today, useDebounced } from "@/lib/ui";

type Member = Profile & { role: AppRole | null };

export default function Issue() {
  const [mq, setMq] = useState(""); const dmq = useDebounced(mq);
  const [bq, setBq] = useState(""); const dbq = useDebounced(bq);
  const [members, setMembers] = useState<Member[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [member, setMember] = useState<Member | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [date, setDate] = useState(today());
  const [settings, setSettings] = useState<SettingsMap | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { loadSettings().then(setSettings).catch(() => {}); }, []);
  useEffect(() => {
    if (!dmq.trim()) { setMembers([]); return; }
    const s = dmq.trim().replace(/[,()]/g, " ");
    void (async () => {
      const { data } = await supabase.from("profiles").select("*").eq("status", "active")
        .or(`name.ilike.%${s}%,roll_number.ilike.%${s}%,email.ilike.%${s}%`).limit(8);
      const ids = (data ?? []).map((p) => p.id as string);
      const { data: roles } = ids.length ? await supabase.from("user_roles").select("user_id,role").in("user_id", ids) : { data: [] };
      const rm = new Map((roles ?? []).map((r) => [r.user_id as string, r.role as AppRole]));
      setMembers(((data ?? []) as Profile[]).map((p) => ({ ...p, role: rm.get(p.id) ?? null })));
    })();
  }, [dmq]);
  useEffect(() => {
    if (!dbq.trim()) { setBooks([]); return; }
    const s = dbq.trim().replace(/[,()]/g, " ");
    void supabase.from("books").select("*").or(`title.ilike.%${s}%,author.ilike.%${s}%`).limit(8).then(({ data }) => setBooks((data ?? []) as Book[]));
  }, [dbq]);

  const due = useMemo(() => {
    if (!settings || !member) return null;
    const days = member.role === "teacher" ? settings.teacher_borrow_days : settings.student_borrow_days;
    const d = new Date(date); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10);
  }, [settings, member, date]);

  async function submit() {
    if (!member || !book) return toast.error("Choose a member and a book");
    setBusy(true);
    const { error } = await supabase.rpc("issue_book", { p_book: book.id, p_member: member.id, p_issue: date });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(`Issued "${book.title}" to ${member.name}${due ? ` — due ${fmtDate(due)}` : ""}`);
    setBook(null); setBq(""); setMember(null); setMq("");
  }

  return (
    <>
      <PageHeader title="Issue book" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card-surface p-4">
          <label className="label-text">Member</label>
          {member ? (
            <div className="flex items-center justify-between rounded-xl bg-secondary p-3">
              <div><p className="font-medium">{member.name}</p><p className="text-xs text-muted-foreground">{member.roll_number ?? member.email} · {member.role}</p></div>
              <button className="text-xs text-gold" onClick={() => setMember(null)}>Change</button>
            </div>
          ) : (
            <>
              <input className="input-field" placeholder="Search name or roll number" value={mq} onChange={(e) => setMq(e.target.value)} />
              <div className="mt-2 space-y-1">{members.map((m) => (
                <button key={m.id} className="block w-full rounded-lg p-2 text-left text-sm hover:bg-secondary" onClick={() => setMember(m)}>
                  {m.name} <span className="text-xs text-muted-foreground">{m.roll_number ?? ""} · {m.role}</span>
                </button>
              ))}</div>
            </>
          )}
        </div>
        <div className="card-surface p-4">
          <label className="label-text">Book</label>
          {book ? (
            <div className="flex items-center justify-between rounded-xl bg-secondary p-3">
              <div><p className="font-medium">{book.title}</p><p className="text-xs text-muted-foreground">{book.available_copies} available</p></div>
              <button className="text-xs text-gold" onClick={() => setBook(null)}>Change</button>
            </div>
          ) : (
            <>
              <input className="input-field" placeholder="Search title or author" value={bq} onChange={(e) => setBq(e.target.value)} />
              <div className="mt-2 space-y-1">{books.map((b) => (
                <button key={b.id} disabled={b.available_copies < 1} className="flex w-full justify-between rounded-lg p-2 text-left text-sm hover:bg-secondary disabled:opacity-40" onClick={() => setBook(b)}>
                  <span>{b.title}</span><span className="text-xs text-muted-foreground">{b.available_copies} left</span>
                </button>
              ))}</div>
            </>
          )}
        </div>
      </div>
      <div className="card-surface mt-4 flex flex-wrap items-end gap-4 p-4">
        <div><label className="label-text">Issue date</label><input type="date" className="input-field" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <p className="text-sm">Due date: <span className="text-gold">{due ? fmtDate(due) : "—"}</span></p>
        <button className="btn-primary ml-auto" onClick={submit} disabled={busy}>{busy && <Spinner />} Issue book</button>
      </div>
    </>
  );
}
