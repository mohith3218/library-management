import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { getSupabase } from "@/integrations/supabase/client";
import { jwtMode } from "@/integrations/jwt-auth";
import { apiResult, libraryApi } from "@/integrations/library-api";
import {
  Empty,
  ErrorBox,
  Modal,
  PageHeader,
  SkeletonList,
  fmtDate,
  rupee,
  useRealtime,
} from "@/lib/ui";
export default function Fines() {
  const [paid, setPaid] = useState("unpaid");
  const [cat, setCat] = useState("");
  const [br, setBr] = useState("");
  const [yr, setYr] = useState("");
  const [cats, setCats] = useState([]);
  const [brs, setBrs] = useState([]);
  const [yrs, setYrs] = useState([]);
  const [rows, setRows] = useState(null);
  const [totals, setTotals] = useState({ c: 0, p: 0 });
  const [err, setErr] = useState("");
  const [collect, setCollect] = useState(null);
  useEffect(() => {
    if (jwtMode) {
      void apiResult(libraryApi.academics()).then(({ data, error }) => {
        if (error) toast.error(error.message);
        if (data) {
          setCats(data.categories);
          setBrs(data.branches);
          setYrs(data.years);
        }
      });
      return;
    }
    void getSupabase()
      .from("categories")
      .select("*")
      .then(({ data }) => setCats(data ?? []));
    void getSupabase()
      .from("branches")
      .select("*")
      .then(({ data }) => setBrs(data ?? []));
    void getSupabase()
      .from("academic_years")
      .select("*")
      .then(({ data }) => setYrs(data ?? []));
  }, []);
  const load = useCallback(async () => {
    const { data, error } = jwtMode
      ? await apiResult(libraryApi.fines())
      : await getSupabase()
          .from("fines")
          .select(
            "id,amount,paid,payment_mode,paid_at,transactions(book_id,due_date,books(title),profiles:member_id(name,roll_number,phone,category_id,branch_id,year_id))",
          )
          .order("id", { ascending: false })
          .limit(500);
    if (error) {
      setErr(error.message);
      return;
    }
    const all = data ?? [];
    setTotals({
      c: all.filter((f) => f.paid).reduce((s, f) => s + Number(f.amount), 0),
      p: all.filter((f) => !f.paid).reduce((s, f) => s + Number(f.amount), 0),
    });
    setErr("");
    setRows(all);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useRealtime(["fines"], () => void load(), "fines");
  async function doCollect(mode) {
    if (!collect) return;
    const { error } = await (jwtMode
      ? apiResult(libraryApi.collect(collect.id, mode))
      : getSupabase().rpc("collect_fine", { p_fine: collect.id, p_mode: mode }));
    if (error) return toast.error(error.message);
    toast.success(`Collected ${rupee(collect.amount)} via ${mode.toUpperCase()}`);
    setCollect(null);
    void load();
  }
  const shown = (rows ?? []).filter((f) => {
    const p = f.transactions?.profiles;
    if (paid === "paid" && !f.paid) return false;
    if (paid === "unpaid" && f.paid) return false;
    if (cat && String(p?.category_id) !== cat) return false;
    if (br && String(p?.branch_id) !== br) return false;
    if (yr && String(p?.year_id) !== yr) return false;
    return true;
  });
  return (
    <>
      <PageHeader title="Fines" />
      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="card-surface p-4">
          <p className="text-xs text-muted-foreground">Collected</p>
          <p className="font-heading text-2xl font-bold text-success">{rupee(totals.c)}</p>
        </div>
        <div className="card-surface p-4">
          <p className="text-xs text-muted-foreground">Pending</p>
          <p className="font-heading text-2xl font-bold text-gold">{rupee(totals.p)}</p>
        </div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <select className="input-field" value={paid} onChange={(e) => setPaid(e.target.value)}>
          <option value="unpaid">Unpaid</option>
          <option value="paid">Paid</option>
          <option value="">All</option>
        </select>
        <select
          className="input-field"
          value={cat}
          onChange={(e) => {
            setCat(e.target.value);
            setBr("");
            setYr("");
          }}
        >
          <option value="">All categories</option>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className="input-field" value={br} onChange={(e) => setBr(e.target.value)}>
          <option value="">All branches</option>
          {brs
            .filter((b) => !cat || String(b.category_id) === cat)
            .map((b) => (
              <option key={b.id} value={b.id}>
                {b.code}
              </option>
            ))}
        </select>
        <select className="input-field" value={yr} onChange={(e) => setYr(e.target.value)}>
          <option value="">All years</option>
          {yrs
            .filter((y) => !cat || String(y.category_id) === cat)
            .map((y) => (
              <option key={y.id} value={y.id}>
                {y.label}
              </option>
            ))}
        </select>
      </div>
      {err ? (
        <ErrorBox text={err} onRetry={load} />
      ) : !rows ? (
        <SkeletonList />
      ) : !shown.length ? (
        <Empty text="No fines" />
      ) : (
        <div className="space-y-2">
          {shown.map((f) => {
            const p = f.transactions?.profiles;
            return (
              <div
                key={f.id}
                className="card-surface flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {p?.name ?? "—"}{" "}
                    <span className="text-xs text-muted-foreground">{p?.roll_number ?? ""}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {f.transactions?.books?.title ?? ""} · due{" "}
                    {fmtDate(f.transactions?.due_date ?? null)}
                  </p>
                  {!f.paid && p?.phone && (
                    <a href={`tel:${p.phone}`} className="text-xs text-gold">
                      Call {p.phone}
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold">{rupee(f.amount)}</span>
                  {f.paid ? (
                    <span className="badge text-success">Paid · {f.payment_mode}</span>
                  ) : (
                    <button className="btn-primary text-xs" onClick={() => setCollect(f)}>
                      Collect
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Modal
        open={!!collect}
        onClose={() => setCollect(null)}
        title={`Collect ${rupee(collect?.amount ?? 0)}`}
      >
        <div className="grid grid-cols-3 gap-2">
          {["cash", "upi", "online"].map((m) => (
            <button key={m} className="btn-secondary" onClick={() => doCollect(m)}>
              {m.toUpperCase()}
            </button>
          ))}
        </div>
      </Modal>
    </>
  );
}
